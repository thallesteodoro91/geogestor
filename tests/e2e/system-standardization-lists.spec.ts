import {test,expect,type Page} from '@playwright/test';
import fs from 'node:fs/promises';import path from 'node:path';import {createRequire} from 'node:module';import AxeBuilder from '@axe-core/playwright';
test.setTimeout(900_000);test.use({actionTimeout:6000});
const out=path.resolve('docs/auditorias/2026-10-18-padronizacao-implementacao/funcional');
const origin=`http://127.0.0.1:${process.env.GEOGESTOR_E2E_WEB_PORT}`,api=`http://127.0.0.1:${process.env.GEOGESTOR_E2E_API_PORT}`;
const ids={client:'8a8a8a8a-8888-4888-8888-888888888881',project:'8a8a8a8a-8888-4888-8888-888888888882',property:'8a8a8a8a-8888-4888-8888-888888888883',license:'8a8a8a8a-8888-4888-8888-888888888884',budget:'8a8a8a8a-8888-4888-8888-888888888885',parcel:'8a8a8a8a-8888-4888-8888-888888888886',environment:'8a8a8a8a-8888-4888-8888-888888888887',task:'8a8a8a8a-8888-4888-8888-888888888888'};
test.beforeAll(async()=>{const root=process.env.GEOGESTOR_E2E_ROOT;if(!root||!/^run-/.test(path.basename(root))||!path.resolve(root).startsWith(path.resolve('scratch/commercial-e2e')+path.sep))throw Error('Somente banco fictício isolado');await fs.mkdir(out,{recursive:true});
 const req=createRequire(path.resolve('apps/api/package.json')),db=req('@libsql/client').createClient({url:`file:${path.join(root,'geogestor.db')}`});
 try{await db.batch([
 {sql:"insert or ignore into clientes (id,nome,tipo_pessoa,situacao,email,celular,municipio,uf) values (?,?,'PF','Ativo','ficticio@example.invalid','(48) 99999-0000','Cidade fictícia','SC')",args:[ids.client,'EXEMPLO FICTÍCIO — Cliente da auditoria']},
 {sql:"insert or ignore into propriedades (id,cliente_id,nome,area_ha,municipio,uf) values (?,?,?,12.5,'Cidade fictícia','SC')",args:[ids.property,ids.client,'EXEMPLO FICTÍCIO — Imóvel de auditoria']},
 {sql:"insert or ignore into projetos (id,cliente_id,propriedade_id,nome,tipo,status,data_inicio,data_entrega,descricao) values (?,?,?,?,'Topografia','Em Andamento','2026-10-01','2026-11-30',?)",args:[ids.project,ids.client,ids.property,'EXEMPLO FICTÍCIO — Projeto da auditoria','EXEMPLO FICTÍCIO — Sem validade operacional']},
 {sql:"insert or ignore into projetos (id,cliente_id,propriedade_id,nome,tipo,status) values (?,?,?,?,'Ambiental','Em Andamento')",args:[ids.environment,ids.client,ids.property,'EXEMPLO FICTÍCIO — Demanda ambiental']},
 {sql:"insert or ignore into ambiental (id,cliente_id,projeto_id,propriedade_id,tipo_demanda,orgao_ambiental,protocolo) values (?,?,?,?,'CAR','Órgão fictício','PROTOCOLO-FICTÍCIO')",args:['8a8a8a8a-8888-4888-8888-888888888889',ids.client,ids.environment,ids.property]},
 {sql:"insert or ignore into licencas (id,cliente_id,projeto_id,numero,orgao,tipo_licenca,data_emissao,data_vencimento,status) values (?,?,?,'EXEMPLO-FICTÍCIO-001','Órgão fictício','LO','2026-10-01','2026-11-30','Válida')",args:[ids.license,ids.client,ids.environment]},
 {sql:"insert or ignore into orcamentos (id,cliente_id,projeto_id,descricao,status,valor_total) values (?,?,?,?,'aprovado',123456)",args:[ids.budget,ids.client,ids.project,'EXEMPLO FICTÍCIO — Orçamento da auditoria']},
 {sql:"insert or ignore into parcelas (id,orcamento_id,numero,valor,valor_pago,data_vencimento,status_pagamento) values (?,?,1,123456,0,'2026-11-30','Pendente')",args:[ids.parcel,ids.budget]},
 {sql:"insert or ignore into despesas (id,cliente_id,projeto_id,descricao,valor,data,categoria,status) values (?,?,?, ?,12345,'2026-11-30','Campo','Pendente')",args:['8a8a8a8a-8888-4888-8888-888888888890',ids.client,ids.project,'EXEMPLO FICTÍCIO — Despesa da auditoria']},
 {sql:"insert or ignore into tarefas (id,cliente_id,projeto_id,titulo,status,prioridade,data_limite) values (?,?,?,?,'A Fazer','Alta','2026-11-30')",args:[ids.task,ids.client,ids.project,'EXEMPLO FICTÍCIO — Tarefa da auditoria']},
 {sql:"insert or ignore into compromissos (id,cliente_id,projeto_id,titulo,tipo,data,hora) values (?,?,?,?,'Reunião','2026-10-18','10:30')",args:['8a8a8a8a-8888-4888-8888-888888888891',ids.client,ids.project,'EXEMPLO FICTÍCIO — Reunião da auditoria']}
 ],'write');}finally{db.close();}
});
async function visit(page:Page,route:string){await page.goto(origin+route);const locked=page.getByRole('heading',{name:'Desbloquear GeoGestor'});await expect(page.locator('#main-content').or(locked)).toBeVisible();if(await locked.isVisible()){await page.getByLabel('Senha local').fill('GeoGestor-E2E-2026');await page.getByRole('button',{name:'Desbloquear',exact:true}).click();}await expect(page.locator('#main-content')).toBeVisible();await expect(page.locator('#local-password')).toBeHidden();await expect(page.locator('[data-route-pathname]')).toBeVisible();await page.evaluate(()=>document.fonts.ready);}
async function prepare(page:Page){await page.addInitScript(port=>{(window as any).electronAPI={getApiPort:()=>port};localStorage.setItem('geogestor_theme','dark');},Number(process.env.GEOGESTOR_E2E_API_PORT));await page.route(/^https?:\/\/(?!127\.0\.0\.1(?::|\/)|localhost(?::|\/))/,r=>r.abort());}
async function database(sql:string,args:any[]=[]){const root=process.env.GEOGESTOR_E2E_ROOT!;if(!path.resolve(root).startsWith(path.resolve('scratch/commercial-e2e')+path.sep))throw Error('Banco isolado obrigatório');const req=createRequire(path.resolve('apps/api/package.json'));const db=req('@libsql/client').createClient({url:`file:${path.join(root,'geogestor.db')}`});try{return (await db.execute({sql,args})).rows;}finally{db.close();}}
async function openAux(page:Page,kind:'viagem'|'fiscal'){await visit(page,'/financeiro');await page.locator('#finance-primary-action').click();await page.getByRole('menuitem',{name:kind==='viagem'?/^Nova viagem/:/fiscal/i}).click();const dialog=page.getByRole('dialog').last();await expect(dialog).toHaveCSS('opacity','1');return dialog;}
async function date(page:Page,id:string){await page.locator('#'+id).click();await page.getByRole('gridcell',{name:'20 de outubro de 2026',exact:true}).click();}
async function shot(page:Page,name:string){await fs.mkdir(out,{recursive:true});await page.screenshot({path:path.join(out,name+'.png'),animations:'disabled'});}

test('listas de todos os menus: página, intervalo, foco, URL e busca sem deslocamento indevido',async({page})=>{
 await prepare(page);const root=process.env.GEOGESTOR_E2E_ROOT!;const req=createRequire(path.resolve('apps/api/package.json')),db=req('@libsql/client').createClient({url:`file:${path.join(root,'geogestor.db')}`});const uuid=(kind:number,i:number)=>`${String(kind).repeat(8)}-7777-4777-8777-${String(i).padStart(12,'0')}`;const statements:any[]=[];
 for(let i=0;i<305;i++)statements.push({sql:"insert or ignore into clientes (id,nome,tipo_pessoa,situacao,created_at) values (?,?,'PF','Ativo','2026-10-01 10:00:00')",args:[uuid(1,i),'EXEMPLO FICTÍCIO — Cliente volume '+i]});
 for(let i=0;i<105;i++)statements.push({sql:"insert or ignore into tarefas (id,projeto_id,titulo,status,prioridade,created_at) values (?,?,?,'A Fazer','Média','2026-10-01 10:00:00')",args:[uuid(2,i),ids.project,'EXEMPLO FICTÍCIO — Tarefa volume '+i]});
 for(let i=0;i<30;i++){
  statements.push({sql:"insert or ignore into propriedades (id,cliente_id,nome,area_ha) values (?,?,?,1)",args:[uuid(3,i),ids.client,'EXEMPLO FICTÍCIO — Propriedade volume '+i]});
  statements.push({sql:"insert or ignore into projetos (id,cliente_id,nome,tipo,status) values (?,?,?,'Ambiental','Em Andamento')",args:[uuid(4,i),ids.client,'EXEMPLO FICTÍCIO — Demanda volume '+i]});
  statements.push({sql:"insert or ignore into ambiental (id,cliente_id,projeto_id,tipo_demanda) values (?,?,?,'CAR')",args:[uuid(5,i),ids.client,uuid(4,i)]});
  statements.push({sql:"insert or ignore into licencas (id,cliente_id,projeto_id,numero,orgao,tipo_licenca,data_emissao,data_vencimento,status) values (?,?,?,?,'Órgão fictício','LO','2026-10-01','2026-11-30','Válida')",args:[uuid(6,i),ids.client,uuid(4,i),'EXEMPLO FICTÍCIO — Licença '+i]});
  statements.push({sql:"insert or ignore into despesas (id,cliente_id,projeto_id,descricao,valor,data,categoria,status) values (?,?,?,?,100,'2026-11-30','Campo','Pendente')",args:[uuid(7,i),ids.client,ids.project,'EXEMPLO FICTÍCIO — Despesa volume '+i]});
 }
 const budget=uuid(8,0);statements.push({sql:"insert or ignore into orcamentos (id,cliente_id,projeto_id,descricao,status,valor_total) values (?,?,?,'EXEMPLO FICTÍCIO — Parcelas de navegação','aprovado',3000)",args:[budget,ids.client,ids.project]});
 for(let i=0;i<30;i++)statements.push({sql:"insert or ignore into parcelas (id,orcamento_id,numero,valor,valor_pago,data_vencimento,status_pagamento) values (?,?,?,100,0,'2026-11-30','Pendente')",args:[uuid(8,i+1),budget,i+1]});
 for(let i=0;i<60;i++)statements.push({sql:"insert or ignore into audit_logs (id,action,entity,new_data) values (?,'INSERT','Cliente',?)",args:[uuid(9,i),JSON.stringify({nome:'EXEMPLO FICTÍCIO — Registro volume '+i})]});
 try{await db.batch(statements,'write');}finally{db.close();}
 const cases=[['Clientes','/clientes?extra=preservado','Paginação de clientes'],['Projetos','/projetos?visualizacao=lista&extra=preservado','Paginação de projetos'],['Ambiental','/ambiental?extra=preservado','Paginação das demandas'],['Licenças','/ambiental?tab=licenciamento&extra=preservado','Paginação das licenças'],['Despesas','/financeiro?tab=pagar&extra=preservado','Paginação de despesas'],['Recebíveis','/financeiro?tab=faturas&extra=preservado','Paginação de contas a receber'],['Tarefas','/tarefas?extra=preservado','Paginação de tarefas'],['Propriedades','/propriedades?extra=preservado','Paginação de propriedades'],['Auditoria','/audit-logs?extra=preservado','Paginação dos logs']];const records=[];
 for (const [name, route, navName] of cases) {
   await test.step(name, async () => {
     await visit(page, route);
     const nav = page.getByRole('navigation', { name: navName, exact: true });
     const next = nav.getByRole('button', { name: /Próxima/ });
     await expect(next).toBeEnabled();
     await next.focus();
     await next.press('Enter');
     const anchor = page.locator('p[tabindex="-1"]:visible');
     await expect(anchor).toBeFocused();
     await expect(anchor).toContainText('Página 2');
     await expect(page).toHaveURL(/extra=preservado/);
     const value = await anchor.textContent();
     const box = await anchor.boundingBox();
     expect(box!.y).toBeGreaterThanOrEqual(0);
     expect(box!.y).toBeLessThan(500);
     await shot(page, 'paginacao-' + name);

     const current = page.url().replace(origin, '');
     await visit(page, current);
     await expect(anchor).toContainText('Página 2');
     const search = page.locator('main input:not([type=hidden]):not([type=checkbox]):visible').first();
     if (await search.count()) {
       await search.fill('EXEMPLO');
       await expect(search).toBeFocused();
     }
     records.push({ name, url: current, summary: value, top: box!.y });
   });
 }
 await visit(page, '/clientes?extra=preservado');
 const clientsPager = page.getByRole('navigation', { name: 'Paginação de clientes', exact: true });
 await expect(clientsPager.getByRole('button', { name: 'Página anterior', exact: true })).toBeDisabled();
 await expect(clientsPager.getByRole('button', { name: 'Página 1', exact: true })).toHaveAttribute('aria-current', 'page');
 await expect(clientsPager.getByRole('button', { name: 'Página 2', exact: true })).toHaveCSS('height', '44px');
 await clientsPager.getByRole('button', { name: 'Página 11', exact: true }).click();
 await expect(clientsPager.getByRole('button', { name: 'Página 11', exact: true })).toHaveAttribute('aria-current', 'page');
 await expect(clientsPager.getByRole('button', { name: 'Próxima página', exact: true })).toBeDisabled();
 await expect(clientsPager.locator('li[aria-hidden="true"]')).toHaveText('…');
 await expect(page.locator('p[tabindex="-1"]:visible')).toBeFocused();
 await expect(page).toHaveURL(/extra=preservado/);
 await page.setViewportSize({ width: 360, height: 800 });
 await expect(clientsPager.getByRole('button', { name: 'Página 11', exact: true })).toBeVisible();
 expect(await clientsPager.evaluate((nav) => nav.scrollWidth)).toBeLessThanOrEqual(await clientsPager.evaluate((nav) => nav.clientWidth));
 await page.setViewportSize({ width: 1120, height: 680 });

 await visit(page, '/projetos?visualizacao=lista&pagina=2&extra=preservado');
 const projectsPager = page.getByRole('navigation', { name: 'Paginação de projetos', exact: true });
 const pageSizeSelect = projectsPager.getByRole('combobox', { name: 'Projetos por página' });
 await expect(pageSizeSelect).toHaveCSS('height', '44px');
 await pageSizeSelect.click();
 await page.getByRole('option', { name: '48 por página', exact: true }).click();
 await expect(page).toHaveURL(/porPagina=48/);
 await expect(page).not.toHaveURL(/pagina=2/);
 await expect(page).toHaveURL(/extra=preservado/);
 await expect(projectsPager.getByRole('button', { name: 'Página 1', exact: true })).toHaveAttribute('aria-current', 'page');
 await expect(projectsPager.locator('li[aria-hidden="true"]')).toHaveCount(0);
 await fs.writeFile(path.join(out,'paginacao-todos-menus.json'),JSON.stringify(records,null,2));
});
