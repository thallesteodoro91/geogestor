import { createRequire } from 'node:module';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { openIsolatedPage, prepareIsolatedPage } from './support/isolated-session';

const origin = `http://127.0.0.1:${process.env.GEOGESTOR_E2E_WEB_PORT}`;
const client = 'af73251b-a378-4460-89e5-dbe5c39bb2b1';
const project = '58c8d491-5946-42bf-9b8d-5987a6b89ba4';
const license = '137a37c9-de27-4379-a133-c05da1242d20';
const navigation = [
  ['/clientes', 'nav[aria-label="Áreas do módulo Comercial"] > div'],
  ['/crm', 'nav[aria-label="Seções do CRM"] > div'],
  ['/calendario', 'nav[aria-label="Áreas de Agenda"] > div'],
  ['/financeiro', 'nav[aria-label="Áreas do Financeiro"] > [role="tablist"]'],
  ['/financeiro?tab=faturas', '[aria-label="Situação das contas a receber"]'],
  ['/financeiro?tab=auxiliares', '[aria-label="Controles financeiros auxiliares"]'],
  ['/ambiental', '[aria-label="Módulo Ambiental"]'],
  ['/projetos?visualizacao=lista', '[aria-label="Formato da visualização dos projetos"]'],
  [`/projetos/${project}`, '[aria-label="Abas de detalhes do projeto"]'],
  [`/clientes/${client}`, '[aria-label="Central do Cliente"]'],
  [`/ambiental/licencas/${license}`, '[aria-label="Detalhes da licença"]'],
  ['/cadastros', '[aria-label="Tipos de cadastro auxiliar"]'],
  ['/relatorios', '[aria-label="Tipo de relatório"]'],
  ['/planejamento', 'nav[aria-label="Áreas do planejamento estratégico"] > [role="tablist"]'],
  ['/planejamento?aba=revisoes', 'nav[aria-label="Listas de governança"]'],
  ['/topografia', '[aria-label="Ferramentas de topografia"]'],
  ['/topografia', '[aria-label="Tipo de conversão"]'],
  ['/configuracoes', '[aria-label="Seções de configuração"]'],
  ['/configuracoes', '[aria-label="Ferramentas de configuração"]'],
  ['/ajuda', 'nav[aria-label="Categorias da Central de Ajuda"]'],
] as const;

test.beforeAll(async () => {
  const fixture = process.env.GEOGESTOR_E2E_ROOT;
  if (!fixture || !path.resolve(fixture).startsWith(path.resolve('scratch/commercial-e2e') + path.sep)) {
    throw new Error('Banco fictício isolado obrigatório');
  }
  const requireApi = createRequire(path.resolve('apps/api/package.json'));
  const db = requireApi('@libsql/client').createClient({ url: `file:${path.join(fixture, 'geogestor.db')}` });
  try {
    await db.batch([
      {
        sql: "insert or ignore into clientes (id, nome, tipo_pessoa, situacao) values (?, ?, 'PF', 'Ativo')",
        args: [client, 'EXEMPLO FICTÍCIO — Navegação'],
      },
      {
        sql: "insert or ignore into projetos (id, cliente_id, nome, tipo, status) values (?, ?, ?, 'Ambiental', 'Em Andamento')",
        args: [project, client, 'EXEMPLO FICTÍCIO — Projeto de navegação'],
      },
      {
        sql: "insert or ignore into licencas (id, cliente_id, projeto_id, numero, orgao, tipo_licenca, data_vencimento, status) values (?, ?, ?, ?, 'Órgão fictício', 'LO', '2030-12-31', 'Válida')",
        args: [license, client, project, 'EXEMPLO FICTÍCIO — Licença de navegação'],
      },
      {
        sql: "insert or ignore into ciclos_estrategicos (id, nome, data_inicio, data_fim, visao, status) values (?, ?, '2026-01-01', '2030-12-31', 'Ciclo fictício', 'ativo')",
        args: ['53369973-92ac-4a8f-a94c-d31966383ae0', 'EXEMPLO FICTÍCIO — Ciclo de navegação'],
      },
    ], 'write');
  } finally {
    db.close();
  }
});

test('abas usam 52 px de altura, texto de 14 px e 12 px entre itens', async ({ page }) => {
  test.setTimeout(160_000);
  await prepareIsolatedPage(page);
  await page.addInitScript(() => localStorage.setItem('geogestor_theme', innerWidth <= 390 ? 'dark' : 'light'));
  await page.route(/^https?:\/\/(?!127\.0\.0\.1(?::|\/)|localhost(?::|\/))/, (route) => route.abort());

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    let currentRoute = '';
    for (const [route, selector] of navigation) {
      await test.step(`${width} px · ${route} · ${selector}`, async () => {
        if (currentRoute !== route) {
          await openIsolatedPage(page, origin + route);
          currentRoute = route;
        }
        const list = page.locator(selector);
        await expect(list).toBeVisible();
        const items = list.locator(':scope > :is(button, a)');
        const measured = await items.evaluateAll((elements) => elements.map((element) => {
          const box = element.getBoundingClientRect();
          return { height: box.height, left: box.left, right: box.right, top: box.top, bottom: box.bottom, font: getComputedStyle(element).fontSize };
        }));
        expect(measured.length).toBeGreaterThanOrEqual(2);
        for (const [index, item] of measured.entries()) {
          expect(item.height).toBe(52);
          expect(item.font).toBe('14px');
          const previous = measured[index - 1];
          if (previous) {
            const gap = Math.abs(item.top - previous.top) < 1 ? item.left - previous.right : item.top - previous.bottom;
            expect(gap).toBeCloseTo(12, 0);
          }
        }
        const bounds = await list.evaluate((element) => {
          const parent = element.parentElement;
          const scrollContainer = parent && getComputedStyle(parent).overflowX === 'auto' ? parent : element;
          const { left, right } = scrollContainer.getBoundingClientRect();
          return { left, right };
        });
        expect(bounds.left).toBeGreaterThanOrEqual(-1);
        expect(bounds.right).toBeLessThanOrEqual(width + 1);
      });
    }
  }

  await openIsolatedPage(page, `${origin}/clientes/${client}`);
  const clientTabs = page.getByRole('tablist', { name: 'Central do Cliente' });
  const selected = clientTabs.locator('[aria-selected="true"]');
  const last = clientTabs.getByRole('tab').last();
  await selected.press('End');
  await expect(last).toHaveAttribute('aria-selected', 'true');
  await expect(last).toBeFocused();
  await expect(page).toHaveURL(/tab=arquivos/);
  await expect(last).toBeInViewport();
});
