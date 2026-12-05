import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'path';
import { resolveScraperExecution } from '../services/scraperService.js';

describe('Scraper Service Execution Resolver', () => {
  it('passes ONLY [keyword, limit] to compiled .exe in Electron packaged production mode', () => {
    const res = resolveScraperExecution({
      env: { USERPROFILE: 'C:\\Users\\TestUser' },
      resourcesPath: 'C:\\App\\resources',
      existsSync: (p) => p === path.join('C:\\App\\resources', 'buscador_prospectos.exe'),
      keyword: 'odontologos caba',
      targetLimit: '25',
    });

    assert.equal(res.isPackaged, true);
    assert.equal(res.isCompiledBinary, true);
    assert.deepEqual(res.spawnArgs, ['odontologos caba', '25']);
    assert.equal(res.excelPath, path.join('C:\\Users\\TestUser', 'Documents', 'leads_sin_web.xlsx'));
  });

  it('uses python -u <script> when no compiled binary exists in dev mode', () => {
    const res = resolveScraperExecution({
      env: {
        SCRAPER_DIR: 'C:\\dev\\scraper',
        npm_lifecycle_event: 'start',
      },
      resourcesPath: undefined,
      existsSync: () => false,
      keyword: 'gimnasios',
      targetLimit: '15',
    });

    assert.equal(res.isPackaged, false);
    assert.equal(res.isCompiledBinary, false);
    assert.equal(res.spawnArgs[0], '-u');
    assert.equal(res.spawnArgs[1], path.join('C:\\dev\\scraper', 'buscador_prospectos.py'));
    assert.equal(res.spawnArgs[2], 'gimnasios');
    assert.equal(res.spawnArgs[3], '15');
  });

  it('respects OUTPUT_EXCEL_PATH override in both dev and production', () => {
    const res = resolveScraperExecution({
      env: {
        USERPROFILE: 'C:\\Users\\TestUser',
        OUTPUT_EXCEL_PATH: 'D:\\Exports\\custom_leads.xlsx',
      },
      resourcesPath: 'C:\\App\\resources',
      existsSync: (p) => p === path.join('C:\\App\\resources', 'buscador_prospectos.exe'),
      keyword: 'restaurantes',
      targetLimit: '10',
    });

    assert.equal(res.excelPath, 'D:\\Exports\\custom_leads.xlsx');
  });
});
