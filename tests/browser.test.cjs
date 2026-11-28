const {test} = require('node:test');
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {createServer} = require('node:http');
const {readFile} = require('node:fs/promises');
const {join} = require('node:path');

const settings = {language:'en',ui_language:'en',category:'',generation_provider:'openai',evaluation_provider:'openai',generation_model:'test',evaluation_model:'test',generation_temperature:0.2,evaluation_temperature:0.2,generation_max_tokens:2000,evaluation_max_tokens:2000,openai_base_url:'http://localhost:1234/v1',mcp_enabled:false};
const grammar = {id:'g',category:'basics',title_en:'Polite sentences',title_it:'Frasi cortesi',description_en:'End a polite sentence with です.',description_it:'Termina una frase cortese con です.'};
const exercise = {id:'first',prompt:'I am a student.',language:'en',difficulty:'standard',grammar,weaknesses:[],attribution:'Original / MIT'};
const result = {uses_target:false,accepted:true,quality:4,ai:{scores:{grammar:95,vocabulary:90,register:90,intent:100},explanation:'The meaning is correct.',suggestions:[],corrections:[],valid_variants:['学生です。']},checks:{findings:[]},next_review:1800000000};

async function setup(t) {
  const server = createServer(async(req,res)=>{
    try {
      const path = req.url === '/' ? 'index.html' : req.url.replace(/^\/static\//,'');
      if (path.includes('..')) throw Error();
      const content = await readFile(join(__dirname,'../trainer/static',path));
      res.setHeader('Content-Type',path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':path.endsWith('.json')?'application/json':'text/html');
      res.end(content);
    } catch {res.writeHead(404).end();}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const browser = await chromium.launch(process.env.PLAYWRIGHT_CHANNEL ? {channel:process.env.PLAYWRIGHT_CHANNEL} : {});
  t.after(async()=>{await browser.close(); server.close();});
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror',error=>errors.push(error.message));
  t.after(()=>assert.deepEqual(errors,[]));
  await page.addInitScript(()=>{
    if (!localStorage.getItem('ui_language')) localStorage.setItem('ui_language','en');
  });
  await page.route('**/api/**',route=>{
    const path = new URL(route.request().url()).pathname;
    const data = path.endsWith('/settings') ? {settings,providers:{},authentication_enabled:false,demo_mode:false} : path.endsWith('/grammar') ? [grammar] : path.endsWith('/exercises') ? exercise : path.endsWith('/answers') ? result : path.endsWith('/hint') ? {references:['学生です。']} : [];
    return route.fulfill({json:data});
  });
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.locator('#practice').waitFor({state:'visible'});
  return page;
}

test('evaluation locks the exercise and hint until it completes',async t=>{
  const page = await setup(t);
  await page.locator('#exercise-form button').click();
  await page.locator('#answer').fill('学生です。');
  let release;
  const gate = new Promise(resolve=>release=resolve);
  await page.route('**/api/answers',async route=>{await gate; await route.fulfill({json:result});});
  await page.locator('#grade').click();
  try {
    assert.equal(await page.locator('#exercise-form button').isDisabled(),true);
    assert.equal(await page.locator('#hint').isDisabled(),true);
    assert.equal(await page.locator('#answer').isEditable(),false);
  } finally {release();}
  await page.locator('#feedback').waitFor({state:'visible'});
  assert.equal(await page.locator('#grade').isDisabled(),true);
  assert.equal(await page.locator('#goal-result').textContent(),'Target structure missed');
  assert.equal(await page.locator('#answer').isEditable(),false);
});

test('provider proxy error is readable, preserves draft, and allows retry',async t=>{
  const page = await setup(t);
  await page.locator('#exercise-form button').click();
  await page.locator('#answer').fill('学生です。');
  await page.route('**/api/answers',route=>route.fulfill({status:502,contentType:'text/html',body:'<h1>Bad gateway</h1>'}));
  await page.locator('#grade').click();
  await page.waitForFunction(()=>!document.getElementById('grade').disabled);
  assert.match(await page.locator('#notice').textContent(),/server|connection|provider/i);
  assert.equal(await page.locator('#answer').inputValue(),'学生です。');
  await page.unroute('**/api/answers');
  await page.locator('#grade').click();
  await page.locator('#feedback').waitFor({state:'visible'});
});

test('priority feedback, a correction attempt and the next sentence remain distinct',async t=>{
  const page = await setup(t);
  const answer = '家に本を読みます。';
  const priority = {fragment:'に',replacement:'で',reason:'Home is where the reading happens.',intended_meaning:null};
  const first = {...result,sentence_id:'s1',accepted:false,ai:{...result.ai,priority,valid_variants:[]}};
  const retry = {...result,sentence_id:'s1',retry_of:'first',ai:{...result.ai,
    prompt_ambiguity:'The source does not specify who is reading.',
    optional_style:'Add the subject for emphasis.',
    valid_variants:[{sentence:'家で本を読みます。',reason:'で marks where the reading happens.'}]}};
  await page.route('**/api/answers',route=>route.fulfill({
    json:route.request().postDataJSON().exercise_id === 'first' ? first : retry
  }));
  await page.route('**/api/exercises/first/retry?*',route=>route.fulfill({
    json:{...exercise,id:'retry',first_attempt:{answer,accepted:false,priority}}
  }));
  await page.route('**/api/exercises/retry/same-point?*',route=>route.fulfill({
    json:{...exercise,id:'next',prompt:'I study at home.'}
  }));
  await page.locator('#exercise-form button').click();
  await page.locator('#answer').fill(answer);
  await page.locator('#grade').click();
  await page.locator('#priority mark').waitFor();
  assert.equal(await page.locator('#priority mark').textContent(),'に');
  assert.match(await page.locator('#priority').textContent(),/に → で.*where the reading happens/);
  await page.getByRole('button',{name:'Retry this sentence'}).click();
  await page.locator('#first-verdict').waitFor();
  assert.match(await page.locator('#first-verdict').textContent(),/First result/);
  assert.equal(await page.locator('#answer').inputValue(),answer);
  await page.locator('#answer').fill('家で本を読みます。');
  await page.locator('#grade').click();
  await page.locator('#retry-label').waitFor();
  assert.match(await page.locator('#session-score').textContent(), /0 out of 1/);
  assert.match(await page.locator('#session-outcomes').textContent(), /1 recovered/);
  assert.equal(await page.locator('#verdict').textContent(),'Correct Japanese · retry the goal');
  assert.match(await page.locator('#variants').textContent(),/で marks where/);
  await page.locator('#ui-language').selectOption('it');
  await page.getByRole('heading',{name:'Giapponese corretto · obiettivo da riprovare'}).waitFor();
  assert.equal(await page.locator('#optional-style h3').textContent(),'Stile facoltativo');
  assert.equal(await page.locator('#prompt-ambiguity h3').textContent(),'Consegna ambigua');
  await page.getByRole('button',{name:'Nuova frase sullo stesso punto'}).click();
  await page.getByRole('heading',{name:'I study at home.'}).waitFor();
  assert.equal(await page.locator('#answer').inputValue(),'');
  assert.equal(await page.locator('#first-attempt').isHidden(),true);
});

test('mode transitions restore AI preference, preserve draft and explain locked controls',async t=>{
  const page = await setup(t);
  await page.locator('#generate').check();
  await page.locator('#exercise-form button').click();
  await page.locator('#answer').fill('私の文');
  for (const mode of ['targeted','review','cram','new','targeted','new']) {
    await page.locator('#mode').selectOption(mode);
    assert.equal(await page.locator('#generate').isDisabled(),mode !== 'new');
    assert.equal(await page.locator('#generate').isChecked(),['new','targeted'].includes(mode));
    assert.equal(await page.locator('#difficulty').isDisabled(),['review','cram'].includes(mode));
    assert.equal(await page.locator('#answer').inputValue(),'私の文');
    assert.ok((await page.locator('#mode-help').textContent()).length > 10);
  }
});

test('save and sync uses edited settings, clears keys and supports a partial source failure',async t=>{
  const page = await setup(t);
  await page.locator('[data-view=settings]').click();
  let saved;
  await page.route('**/api/settings',route=>{
    if (route.request().method() === 'PUT') {
      saved=route.request().postDataJSON();
      return route.fulfill({json:{ok:true}});
    }
    return route.fulfill({json:{settings:{...settings,...saved,openai_api_key:undefined},providers:{openai_key_configured:true},authentication_enabled:false,demo_mode:false}});
  });
  await page.route('**/api/mcp/sync',route=>{
    assert.equal(saved.mcp_enabled,true);
    return route.fulfill({json:{items:[{source:'wanikani',evidence:{characters:'本',slug:'本',subject_type:'kanji'}}],unavailable:['bunpro']}});
  });
  await page.locator('[name=mcp_enabled]').check();
  await page.locator('[name=openai_api_key]').fill('test-key');
  await page.locator('#sync').click();
  await page.waitForFunction(()=>document.getElementById('notice').textContent.includes('Some sources'));
  assert.equal(await page.locator('[name=openai_api_key]').inputValue(),'');
  assert.match(await page.locator('#sync-status').textContent(),/1.*bunpro/);
  assert.match(await page.locator('#sync-items').textContent(),/本/);
});

test('history, journal, progress and translated feedback render without errors',async t=>{
  const page = await setup(t);
  await page.route('**/api/history',route=>route.fulfill({json:[{prompt:exercise.prompt,answer:'学生です。',created_at:1800000000,result:JSON.stringify(result)}]}));
  await page.route('**/api/journal',route=>route.fulfill({json:[{grammar_id:'g',title_en:'Polite sentences',title_it:'Frasi cortesi',resolved:0,observations:JSON.stringify({...result,weaknesses:[]})}]}));
  await page.route('**/api/journal/g/resolve',route=>route.fulfill({json:{ok:true}}));
  await page.route('**/api/stats',route=>route.fulfill({json:{attempts:1,due:0,axes:{grammar:95,vocabulary:90,register:90,coverage:4,independence:100,recall:0},grammar:{g:{attempts:1,accepted:1}},sources:[],weaknesses:{items:[]}}}));
  await page.locator('#exercise-form button').click();
  await page.locator('#answer').fill('学生です。');
  await page.locator('#grade').click();
  await page.locator('#feedback').waitFor({state:'visible'});
  await page.setViewportSize({width:1440,height:900});
  await page.locator('[data-view=stats]').click();
  await page.locator('#stats-axes strong').first().waitFor();
  await page.screenshot({path:'test-results/progress.jpg',quality:85,fullPage:true});
  await page.locator('[data-view=practice]').click();
  await page.locator('#ui-language').selectOption('it');
  await page.getByRole('heading',{name:'Giapponese corretto · obiettivo da riprovare'}).waitFor();
  for (const view of ['history','journal','stats','practice']) {
    await page.locator(`[data-view=${view}]`).click();
    await page.locator(`#${view}`).waitFor({state:'visible'});
  }
  assert.equal(await page.locator('#grade').isDisabled(),true);
  assert.equal(await page.locator('#answer').inputValue(),'学生です。');
});

test('desktop and phone layouts stay within viewport and capture reviewable screens',async t=>{
  const page = await setup(t);
  await page.setViewportSize({width:1440,height:1000});
  await page.screenshot({path:'test-results/practice-empty.png',fullPage:true});
  await page.locator('#exercise-form button').click();
  await page.locator('#answer').fill('学生です。');
  await page.screenshot({path:'test-results/practice-desktop.png',fullPage:true});
  await page.screenshot({path:'test-results/practice.jpg',quality:85,fullPage:true});
  await page.setViewportSize({width:768,height:1024});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true);
  await page.screenshot({path:'test-results/practice-tablet.png',fullPage:true});
  await page.setViewportSize({width:1440,height:1000});
  await page.locator('#grade').click();
  await page.locator('#feedback').waitFor({state:'visible'});
  await page.screenshot({path:'test-results/feedback-desktop.png',fullPage:true});
  await page.setViewportSize({width:390,height:844});
  await page.waitForFunction(()=>!document.getElementById('session-options').open);
  assert.ok((await page.locator('#prompt').boundingBox()).y < 500);
  await page.locator('#session-options > summary').click();
  await page.locator('#mode').selectOption('targeted');
  assert.equal(await page.locator('#generate').isDisabled(),true);
  await page.locator('#session-options > summary').click();
  await page.locator('#ui-language').selectOption('it');
  await page.waitForFunction(()=>document.documentElement.lang === 'it');
  for (const button of await page.locator('#nav button').all()) {
    const box = await button.boundingBox();
    assert.ok(box.x >= 12 && box.x + box.width <= 378);
  }
  await page.locator('#ui-language').selectOption('en');
  for (const view of ['practice','settings']) {
    await page.locator(`[data-view=${view}]`).click();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth),true);
    await page.screenshot({path:`test-results/${view}-mobile.png`,fullPage:true});
  }
});

test('failed generation preserves the current exercise and its answer',async t=>{
  const page = await setup(t);
  await page.locator('#exercise-form button').click();
  await page.locator('#answer').fill('学生です。');
  await page.route('**/api/exercises',route=>route.fulfill({status:502,json:{detail:'provider_incomplete'}}));
  await page.locator('#generate').check();
  await page.locator('#exercise-form button').click();
  await page.waitForFunction(()=>document.getElementById('notice').textContent.includes('output limit'));
  assert.equal(await page.locator('#answer').inputValue(),'学生です。');
  assert.equal(await page.locator('#prompt').textContent(),exercise.prompt);
  assert.equal(await page.locator('#generate').isEnabled(),true);
  assert.equal(await page.locator('#difficulty').isEnabled(),true);
});

test('expired session requires login and logout clears the previous exercise',async t=>{
  const page = await setup(t);
  await page.locator('#exercise-form button').click();
  await page.locator('#answer').fill('学生です。');
  let loggedIn=false;
  await page.route('**/api/settings',route=>route.fulfill({json:{settings,providers:{},authentication_enabled:true,demo_mode:false}}));
  await page.route('**/api/history',route=>route.fulfill(loggedIn ? {json:[]} : {status:401,json:{detail:'authentication_required'}}));
  await page.route('**/api/login',route=>{loggedIn=true; return route.fulfill({json:{ok:true}});});
  await page.locator('[data-view=history]').click();
  await page.locator('#login').waitFor({state:'visible'});
  assert.equal(await page.locator('#nav').isVisible(),false);
  await page.locator('#password').fill('test-password-long-enough');
  await page.locator('#login-form button').click();
  await page.locator('#practice').waitFor({state:'visible'});
  assert.equal(await page.locator('#answer').inputValue(),'学生です。');
  await page.locator('[data-view=settings]').click();
  await page.locator('#logout').click();
  await page.locator('#login').waitFor({state:'visible'});
  assert.equal(await page.locator('#answer').inputValue(),'');
});

 test('incorrect password displays the credentials error and can be retried',async t=>{
  const page = await setup(t);
  await page.route('**/api/history',route=>route.fulfill({status:401,json:{detail:'authentication_required'}}));
  await page.route('**/api/login',route=>route.fulfill({status:401,json:{detail:'invalid_credentials'}}));
  await page.locator('[data-view=history]').click();
  await page.locator('#password').fill('incorrect-password-long');
  await page.locator('#login-form button').click();
  await page.waitForFunction(()=>document.getElementById('notice').textContent.includes('Invalid password'));
  assert.equal(await page.locator('#login-form button').isEnabled(),true);
});

test('English preference survives bootstrap and theme persists across reloads',async t=>{
  const page=await setup(t);
  await page.route('**/api/settings',route=>route.fulfill({json:{settings:{...settings,ui_language:'it'},providers:{},authentication_enabled:false,demo_mode:false}}));
  await page.reload();
  await page.locator('#practice').waitFor({state:'visible'});
  assert.equal(await page.locator('html').getAttribute('lang'),'en');
  await page.locator('#theme').selectOption('dark');
  await page.reload();
  await page.locator('#practice').waitFor({state:'visible'});
  assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
  await page.locator('#exercise-form button').click();
  await page.locator('#exercise').waitFor({state:'visible'});
  assert.equal(await page.locator('#prompt').getAttribute('lang'),'en');
  await page.locator('#answer').fill('学生です。');
  await page.locator('#grade').click();
  await page.locator('#feedback').waitFor({state:'visible'});
  await page.screenshot({path:'test-results/dark-desktop.png',fullPage:true});
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.screenshot({path:'test-results/dark-mobile.png',fullPage:true});
  await page.locator('#theme').selectOption('system');
  await page.emulateMedia({colorScheme:'light'});
  await page.waitForFunction(()=>document.documentElement.dataset.theme==='light');
});

test('a focused session previews an editable goal, resumes after reload and preserves summaries', async t => {
  const page = await setup(t);
  const requests = [];
  let failGeneration = false;
  await page.route('**/api/exercises', route => {
    if (failGeneration) return route.fulfill({status:502,json:{detail:'provider_failed'}});
    const request = route.request().postDataJSON();
    requests.push(request);
    return route.fulfill({json:{...exercise,id:String(requests.length),goal:request.goal}});
  });
  await page.route('**/api/answers', route => route.fulfill({json:{
    ...result, checks:{findings:[], goal:{target:{particles:true},met:true,particles:['は','で','と','を'],demonstratives:[]}},
  }}));

  await page.locator('#goal-request').fill('Frasi con 4 o 5 particelle insieme');
  assert.match(await page.locator('#goal-interpretation').textContent(), /4–5.*repetitions allowed/);
  assert.equal(requests.length, 0);
  await page.locator('#goal-preview summary').click();
  await page.locator('#goal-distinct').check();
  assert.match(await page.locator('#goal-interpretation').textContent(), /all different/);
  await page.locator('#next-exercise').click();
  await page.locator('#active-goal').waitFor();
  assert.deepEqual(requests[0].goal, {particles:{minimum:4,maximum:5,distinct:true},demonstratives:false});
  await page.locator('#answer').fill('私は家で友達と本を読みます。');
  await page.locator('#grade').click();
  await page.locator('#goal-result').waitFor();
  await page.reload();
  await page.locator('#active-goal').waitFor();
  assert.match(await page.locator('#active-goal-text').textContent(), /all different/);
  assert.match(await page.locator('#goal-result').textContent(), /met/);
  await page.locator('#next-exercise').click();
  await page.waitForFunction(() => document.getElementById('feedback').hidden);
  assert.deepEqual(requests[1].goal, requests[0].goal);

  await page.locator('#ui-language').selectOption('it');
  await page.waitForFunction(() => document.documentElement.lang === 'it');
  await page.locator('#goal-request').fill('Sistema こ・そ・あ・ど');
  failGeneration = true;
  await page.locator('#next-exercise').click();
  await page.waitForFunction(() => document.getElementById('notice').dataset.kind === 'error');
  assert.match(await page.locator('#active-goal-text').textContent(), /4–5/);
  assert.equal(await page.locator('#goal-summaries').isVisible(), false);
  failGeneration = false;
  await page.locator('#next-exercise').click();
  await page.locator('#goal-summary-list li').first().waitFor();
  assert.match(await page.locator('#goal-summary-list li').first().textContent(), /4–5.*1 su 1 · 100%/);
  assert.match(await page.locator('#active-goal-text').textContent(), /dimostrativi/i);

  await page.locator('#end-goal').click();
  await page.locator('#exercise-empty').waitFor();
  await page.reload();
  await page.locator('#goal-summaries').waitFor();
  assert.equal(await page.locator('#goal-summary-list li').count(), 2);
  await page.locator('#next-exercise').click();
  await page.locator('#exercise').waitFor();
  assert.equal(requests[3].goal, undefined);
});

test('session score counts distinct first verdicts and keeps recoveries separate', async t => {
  const page = await setup(t);
  const score = page.locator('#session-score');
  const outcomes = page.locator('#session-outcomes');
  const grade = page.locator('#grade');
  let sentence = 'skipped';
  let presented = 0;
  let evaluations = 0;
  await page.route('**/api/exercises', route => route.fulfill({json:{
    ...exercise, id:String(++presented), sentence_id:sentence,
  }}));
  await page.route('**/api/answers', route => {
    evaluations++;
    const {attempt} = route.request().postDataJSON();
    if (sentence === 'missing') return route.fulfill({json:{}});
    const rejected = attempt === 1 && [3, 9, 10].includes(sentence);
    const finding = {severity:'error', code:'duplicate_particle', value:'を'};
    return route.fulfill({json:{
      ...result, attempt, accepted:!rejected, hinted:sentence === 1 || sentence === 10 && attempt === 2,
      uses_target:attempt === 2 || [1, 2, 4, 5, 10].includes(sentence),
      checks:{findings:rejected ? [finding, finding] : []},
    }});
  });
  const next = async id => {
    sentence = id;
    await page.locator('#next-exercise').click();
    await page.waitForFunction(() => document.querySelector('main').getAttribute('aria-busy') === 'false');
  };
  const submit = async answer => {
    await page.locator('#answer').fill(answer);
    await grade.evaluate(button => {
      button.form.requestSubmit(button);
      button.form.requestSubmit(button);
    });
    await page.waitForFunction(() => document.querySelector('main').getAttribute('aria-busy') === 'false');
  };
  await page.locator('#ui-language').selectOption('it');
  await page.waitForFunction(() => document.getElementById('session-score').textContent === 'Nessuna frase valutata');
  await next('skipped');
  await next('missing');
  await submit('学生です。');
  assert.equal(await score.textContent(), 'Nessuna frase valutata');
  assert.equal(await page.locator('#answer').inputValue(), '学生です。');

  for (let id = 1; id <= 10; id++) {
    await next(id);
    await submit('学生です。');
    if (id === 3) {
      assert.match(await score.textContent(), /2 su 3 · 67%/);
      assert.equal(await grade.isDisabled(), true);
      await page.reload();
      await page.locator('#feedback').waitFor();
      assert.match(await score.textContent(), /2 su 3 · 67%/);
      assert.equal(await page.locator('#answer').isEditable(), true);
    }
    if (id === 10) assert.match(await outcomes.textContent(), /9\/10 corrette · 7\/10 mirate/);
    if ([3, 9, 10].includes(id)) await submit('私は学生です。');
  }
  assert.equal(await score.textContent(), 'Frasi corrette al primo tentativo: 7 su 10 · 70%');
  assert.match(await outcomes.textContent(), /10\/10 corrette · 7\/10 mirate · 2 con suggerimenti · 8 corrette senza suggerimenti · 3 recuperate/);
  assert.equal(evaluations, 14);
  await next(3);
  await submit('学生です。');
  assert.match(await score.textContent(), /7 su 10 · 70%/);
  await page.locator('#end-goal').click();
  assert.match(await page.locator('#goal-summary-list li').first().textContent(), /Esempio ricorrente:.*を.*\(3 frasi\)/);
  assert.equal(await score.textContent(), 'Nessuna frase valutata');

  for (let id = 11; id <= 20; id++) {
    await next(id);
    await submit('学生です。');
  }
  assert.match(await score.textContent(), /10 su 10 · 100%/);
});

test('mobile focused practice keeps the first verdict across correction and reload', async t => {
  const {spawn} = require('node:child_process');
  const {createInterface} = require('node:readline');
  const {once} = require('node:events');
  const server = spawn('uv', ['run', '--frozen', 'python', '-m', 'tests.browser_fixture'],
    {stdio:['ignore','pipe','inherit']});
  const closed = once(server, 'exit');
  t.after(async () => { server.kill(); await closed; });
  const [origin] = await Promise.race([once(createInterface({input:server.stdout}), 'line'),
    closed.then(() => { throw Error('Trainer exited before startup'); })]);
  const browser = await chromium.launch(process.env.PLAYWRIGHT_CHANNEL ? {channel:process.env.PLAYWRIGHT_CHANNEL} : {});
  t.after(() => browser.close());
  for (const [language, request, level] of [['it','particelle','easy'], ['en','4–5 particles','standard'],
    ['it','こ・そ・あ・ど','easy']]) {
    const context = await browser.newContext({viewport:{width:390,height:844}, isMobile:true, hasTouch:true});
    const page = await context.newPage();
    await page.goto(origin);
    await page.locator('#practice').waitFor();
    await page.locator('#ui-language').selectOption(language);
    await page.locator('#session-options > summary').click();
    await page.locator('#source-language').selectOption(language);
    await page.locator('#goal-request').fill(request);
    await page.locator('#difficulty').selectOption(level);
    await page.locator('#next-exercise').click();
    await page.locator('#active-goal').waitFor();
    const goal = await page.locator('#active-goal-text').textContent();
    const score = page.locator('#session-score');
    assert.match(await score.textContent(), /Nessuna|No sentences/i);
    const answer = page.locator('#answer');
    const submit = async value => {
      await page.locator('main[aria-busy="false"]').waitFor();
      await answer.focus();
      await answer.press('ControlOrMeta+a');
      await page.keyboard.insertText(value);
      await answer.press('Tab');
      const response = page.waitForResponse(r => r.url().endsWith('/api/answers'));
      await page.locator('#grade').press('Enter');
      return (await response).status();
    };
    assert.equal(await submit('失敗'), 502);
    assert.equal(await answer.inputValue(), '失敗');
    assert.equal(await submit('学校にに行きます。'), 200);
    await page.locator('#feedback').waitFor();
    const firstScore = await score.textContent();
    assert.match(firstScore, /0 (su|out of) 1 · 0%/);
    await page.locator('#hint').click();
    await page.waitForFunction(() => document.getElementById('hint-text').textContent.length > 0);
    const reference = (await page.locator('#hint-text').innerText()).split(' / ')[0];
    assert.equal(await submit(reference), 200);
    await page.waitForFunction(() => document.querySelector('#feedback').dataset.accepted === 'true');
    await page.reload();
    await page.locator('#feedback').waitFor();
    assert.equal(await page.locator('#active-goal-text').textContent(), goal);
    assert.equal(await page.locator('#verdict').innerText(), language === 'it'
      ? 'Traduzione corretta e naturale' : 'Correct and natural translation');
    assert.equal(await score.textContent(), firstScore);
    assert.match(await page.locator('#session-outcomes').textContent(), /1 recuperat|1 recover/i);
    assert.equal(await answer.inputValue(), reference);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    const tab = await context.newPage();
    await tab.goto(origin);
    await tab.locator('#practice').waitFor();
    assert.match(await tab.locator('#session-score').textContent(), /Nessuna|No sentences/i);
    assert.equal(await tab.locator('#active-goal').isVisible(), false);
    await context.close();
  }
});
