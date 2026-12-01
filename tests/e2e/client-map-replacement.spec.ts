import { createRequire } from 'node:module';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { isolatedGet, openIsolatedPage, prepareIsolatedPage } from './support/isolated-session';

const clientId = '8b1f864a-0a3e-4c97-9b6e-e57a5057ecfa';
const web = `http://127.0.0.1:${process.env.GEOGESTOR_E2E_WEB_PORT}`;
const api = `http://127.0.0.1:${process.env.GEOGESTOR_E2E_API_PORT}`;

function survey(name: string, width: number) {
  return {
    name,
    mimeType: 'application/geo+json',
    buffer: Buffer.from(JSON.stringify({
      type: 'Polygon',
      coordinates: [[[-49, -28], [-49 + width, -28], [-49 + width, -27.999], [-49, -27.999], [-49, -28]]]
    }))
  };
}

test('preserva o mapa ao cancelar ou falhar, substitui após confirmar e atualiza a área do polígono', async ({ page }) => {
  test.setTimeout(100_000);
  await prepareIsolatedPage(page);
  const requireApi = createRequire(path.resolve('apps/api/package.json'));
  const db = requireApi('@libsql/client').createClient({ url: `file:${path.join(process.env.GEOGESTOR_E2E_ROOT!, 'geogestor.db')}` });
  try {
    await db.batch([
      { sql: 'insert into clientes (id, nome) values (?, ?)', args: [clientId, 'EXEMPLO FICTÍCIO — Mapa'] },
      { sql: 'insert into propriedades (id, cliente_id, nome, area_ha) values (?, ?, ?, 42)', args: ['propriedade-mapa', clientId, 'Imóvel fictício'] }
    ], 'write');
  } finally {
    db.close();
  }

  await page.route(/^https?:\/\/(?!127\.0\.0\.1(?::|\/)|localhost(?::|\/))/, (route) => route.abort());
  await openIsolatedPage(page, `${web}/clientes/${clientId}`);
  const input = page.getByLabel('Selecionar levantamento vetorial', { exact: true });
  const dialog = page.getByRole('alertdialog', { name: 'Substituir a camada atual?' });
  const layers = async () => {
    const response = await isolatedGet(page, `${api}/api/arquivos/cliente/${clientId}/geo`);
    expect(response.ok()).toBe(true);
    return (await response.json()).geoFeatures as Array<{ id: string; status: string; fileName: string; areaM2: number }>;
  };
  const importResponse = () => page.waitForResponse((response) => response.url().endsWith('/api/arquivos/upload/stream'));

  await expect(page.getByText('Área Total Cadastrada')).toBeVisible();
  await expect(page.getByText('42,00 ha', { exact: true })).toBeVisible();
  const firstImport = importResponse();
  await input.setInputFiles(survey('primeiro.geojson', 0.001));
  expect((await firstImport).ok()).toBe(true);
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Área aproximada dos polígonos do mapa atual')).toBeVisible();
  const [first] = await layers();
  expect(first.areaM2).toBeGreaterThan(10_000);
  expect(first.areaM2).toBeLessThan(12_000);

  await input.setInputFiles(survey('cancelado.geojson', 0.003));
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Cancelar' })).toBeFocused();
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(dialog).toBeHidden();
  expect((await layers()).map((item) => item.fileName)).toEqual(['primeiro.geojson']);

  await input.setInputFiles({ name: 'invalido.geojson', mimeType: 'application/geo+json', buffer: Buffer.from('{"type":"Invalido"}') });
  const failedImport = importResponse();
  await dialog.getByRole('button', { name: 'Substituir camada' }).click();
  expect((await failedImport).ok()).toBe(false);
  await expect(page.getByText('Processando levantamento…')).toBeHidden();
  expect((await layers()).filter((item) => item.status === 'ready').map((item) => item.id)).toEqual([first.id]);

  await input.setInputFiles(survey('segundo.geojson', 0.002));
  const replacement = importResponse();
  await dialog.getByRole('button', { name: 'Substituir camada' }).click();
  expect((await replacement).ok()).toBe(true);
  await expect(page.getByText('Processando levantamento…')).toBeHidden();
  const [second, ...others] = await layers();
  expect(others).toEqual([]);
  expect(second.fileName).toBe('segundo.geojson');
  expect(second.areaM2 / first.areaM2).toBeCloseTo(2, 4);
  for (const name of ['Ocultar', 'Reprocessar camada', 'Ver relatório', 'Relatório JSON', 'Relatório PDF', 'Remover camada']) {
    await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
  }

  await openIsolatedPage(page, `${web}/clientes/${clientId}`);
  await expect(page.getByText('Área aproximada dos polígonos do mapa atual')).toBeVisible();
  await page.getByRole('button', { name: /Unidade da área total/ }).click();
  await page.getByRole('menuitemradio', { name: /Metros quadrados/ }).click();
  const area = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(second.areaM2);
  await expect(page.getByText(`${area} m²`, { exact: true })).toBeVisible();
  await page.getByRole('tab', { name: /^Arquivos/ }).click();
  await expect(page.getByText('primeiro.geojson', { exact: true })).toBeVisible();
  await expect(page.getByText('segundo.geojson', { exact: true })).toBeVisible();
  await expect(page.getByText('cancelado.geojson', { exact: true })).toHaveCount(0);
});
