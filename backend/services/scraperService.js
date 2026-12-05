import { spawn, exec } from 'child_process';
import path from 'path';
import fs from 'fs';

/**
 * Resuelve de forma determinística el ejecutable, argumentos, CWD y ruta del Excel
 * tanto en desarrollo como en paquete portable de Electron (sin rutas personales hardcodeadas).
 */
export function resolveScraperExecution({
  env = process.env,
  resourcesPath = process.resourcesPath,
  existsSync = fs.existsSync,
  keyword,
  targetLimit,
}) {
  const scraperDir = env.SCRAPER_DIR || path.resolve(process.cwd(), '..', 'scraping pyton');
  const devPythonPath = env.SCRAPER_PYTHON_PATH || path.join(scraperDir, 'venv', 'Scripts', 'python.exe');
  const devScriptPath = env.SCRAPER_SCRIPT_PATH || path.join(scraperDir, 'buscador_prospectos.py');
  const localExePath = env.SCRAPER_EXE_PATH || path.join(scraperDir, 'dist', 'buscador_prospectos.exe');
  const devExcelPath = env.OUTPUT_EXCEL_PATH || path.join(scraperDir, 'leads_sin_web.xlsx');

  const isPackaged = resourcesPath !== undefined && !env.npm_lifecycle_event;

  let exePath = devPythonPath;
  let execCwd = scraperDir;
  let excelPath = devExcelPath;
  let isCompiledBinary = false;

  if (isPackaged) {
    const prodExePath = path.join(resourcesPath, 'buscador_prospectos.exe');
    if (existsSync(prodExePath)) {
      exePath = prodExePath;
      execCwd = resourcesPath;
      isCompiledBinary = true;

      const userHome = env.USERPROFILE || env.HOMEPATH || env.HOME || resourcesPath;
      excelPath = env.OUTPUT_EXCEL_PATH || path.join(userHome, 'Documents', 'leads_sin_web.xlsx');
    }
  } else if (existsSync(localExePath)) {
    exePath = localExePath;
    execCwd = path.dirname(localExePath);
    isCompiledBinary = true;
  }

  const spawnArgs = isCompiledBinary
    ? [keyword, targetLimit]
    : ['-u', devScriptPath, keyword, targetLimit];

  return {
    isPackaged,
    isCompiledBinary,
    exePath,
    execCwd,
    excelPath,
    spawnArgs,
  };
}

/**
 * Ejecuta el script de Python / binario compilado buscador_prospectos en segundo plano,
 * captura sus logs en tiempo real y los envía al cliente mediante SSE.
 */
export const analyzeCompanyWebsites = async (
  keywordsList,
  limit,
  onProgress = () => {},
  sessionState = { aborted: false }
) => {
  if (!keywordsList || !Array.isArray(keywordsList) || keywordsList.length === 0) {
    return [];
  }

  onProgress({
    type: 'log',
    message: '[SISTEMA] Iniciando prospección optimizada en Google Maps desde la interfaz...',
  });

  const results = [];
  let totalLeadsCount = 0;
  const targetLimit = limit ? String(limit) : '15';
  let lastExcelPath = '';

  try {
    for (let i = 0; i < keywordsList.length; i++) {
      const keyword = keywordsList[i];

      if (sessionState.aborted) {
        onProgress({
          type: 'log',
          message: '[SISTEMA] Búsqueda detenida manualmente.',
          status: 'stopped',
        });
        return results;
      }

      const execConfig = resolveScraperExecution({ keyword, targetLimit });
      lastExcelPath = execConfig.excelPath;

      if (execConfig.isPackaged) {
        const templateExcelPath = path.join(process.resourcesPath, 'leads_sin_web.xlsx');
        if (!fs.existsSync(execConfig.excelPath) && fs.existsSync(templateExcelPath)) {
          try {
            fs.copyFileSync(templateExcelPath, execConfig.excelPath);
          } catch (copyErr) {
            console.error('[SISTEMA] Error copiando plantilla Excel a Documentos:', copyErr);
            lastExcelPath = templateExcelPath;
          }
        }
      }

      onProgress({
        type: 'log',
        message: `🔍 [${i + 1}/${keywordsList.length}] Consultando Google Maps para: "${keyword}" (Límite: ${targetLimit})`,
      });

      await new Promise((resolve, reject) => {
        const childProc = spawn(execConfig.exePath, execConfig.spawnArgs, {
          cwd: execConfig.execCwd,
          env: {
            ...process.env,
            OUTPUT_EXCEL_PATH: lastExcelPath,
          },
        });

        let stdoutBuffer = '';

        const abortInterval = setInterval(() => {
          if (sessionState.aborted) {
            childProc.kill();
            clearInterval(abortInterval);
            resolve();
          }
        }, 500);

        const cleanup = () => clearInterval(abortInterval);

        childProc.stdout.on('data', (data) => {
          stdoutBuffer += data.toString();
          const lines = stdoutBuffer.split('\n');
          stdoutBuffer = lines.pop() ?? '';

          for (const line of lines) {
            const cleanLine = line.trim();
            if (!cleanLine) continue;

            if (cleanLine.includes('[OBJETIVO SIN WEB]')) {
              totalLeadsCount++;
              onProgress({
                type: 'log',
                message: cleanLine,
                leadsCount: totalLeadsCount,
              });
            } else {
              onProgress({
                type: 'log',
                message: cleanLine,
              });
            }
          }
        });

        childProc.stderr.on('data', (data) => {
          const errLine = data.toString().trim();
          if (errLine) {
            onProgress({ type: 'log', message: `[PYTHON-ERR] ${errLine}` });
          }
        });

        childProc.on('error', (err) => {
          cleanup();
          onProgress({
            type: 'log',
            message: `[ERROR-SISTEMA] Error al iniciar proceso Python: ${err.message}`,
          });
          reject(err);
        });

        childProc.on('close', (code) => {
          cleanup();
          onProgress({
            type: 'log',
            message: `🎯 Criterio "${keyword}" completado con éxito (código de salida ${code}).`,
          });
          resolve();
        });
      });
    }

    onProgress({
      type: 'log',
      message:
        "🏁 Prospección finalizada. Todos los leads sin web válidos fueron inyectados en la planilla 'leads_sin_web.xlsx'.",
      status: 'finished',
      leadsCount: totalLeadsCount,
    });

    if (lastExcelPath && fs.existsSync(lastExcelPath)) {
      exec(`start "" "${lastExcelPath}"`);
    }

    return results;
  } catch (error) {
    console.error('[SISTEMA] Error en analyzeCompanyWebsites:', error);
    onProgress({
      type: 'log',
      message: `[ERROR-CRITICO] ${error.message}`,
      status: 'error',
    });
    throw error;
  }
};
