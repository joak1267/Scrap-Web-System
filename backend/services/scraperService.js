import { spawn, exec } from 'child_process';
import path from 'path';
import fs from 'fs';

/**
 * Ejecuta el script de Python buscador_prospectos.py en segundo plano,
 * captura sus logs en tiempo real y los envía al cliente mediante SSE.
 *
 * @param {Array<string>} keywordsList - Criterios de búsqueda en Google Maps.
 * @param {number} limit - Límite de locales a escanear en cada búsqueda.
 * @param {Function} onProgress - Callback SSE para logs en tiempo real.
 * @param {Object} sessionState - Control de detención manual ({ aborted: false }).
 * @returns {Promise<Array<Object>>} - Leads vacíos (guardado local directo en Excel).
 */
export const analyzeCompanyWebsites = async (keywordsList, limit, onProgress = () => {}, sessionState = { aborted: false }) => {
  if (!keywordsList || !Array.isArray(keywordsList) || keywordsList.length === 0) {
    return [];
  }

  onProgress({ type: 'log', message: '[SISTEMA] Iniciando prospección optimizada en Google Maps desde la interfaz...' });

  const results = [];
  let totalLeadsCount = 0;
  const targetLimit = limit ? String(limit) : '15';

  // Configuración de rutas adaptativa (producción vs desarrollo)
  const devPythonPath = 'C:\\Users\\soyto.JOAQUIN2206\\OneDrive\\Desktop\\Proyectos\\scraping pyton\\venv\\Scripts\\python.exe';
  const devScriptPath = 'C:\\Users\\soyto.JOAQUIN2206\\OneDrive\\Desktop\\Proyectos\\scraping pyton\\buscador_prospectos.py';
  const devCwd = 'C:\\Users\\soyto.JOAQUIN2206\\OneDrive\\Desktop\\Proyectos\\scraping pyton';
  const devExcelPath = 'C:\\Users\\soyto.JOAQUIN2206\\OneDrive\\Desktop\\Proyectos\\scraping pyton\\leads_sin_web.xlsx';

  const localExePath = 'C:\\Users\\soyto.JOAQUIN2206\\OneDrive\\Desktop\\Proyectos\\scraping pyton\\dist\\buscador_prospectos.exe';
  
  let exePath = devPythonPath;
  let spawnArgs = [];
  let execCwd = devCwd;
  let excelPath = devExcelPath;

  // Verificamos si estamos corriendo empaquetados en Electron
  const isPackaged = process.resourcesPath !== undefined && !process.env.npm_lifecycle_event;

  if (isPackaged) {
    // Rutas de producción en el paquete portable de Electron
    const prodExePath = path.join(process.resourcesPath, 'buscador_prospectos.exe');
    if (fs.existsSync(prodExePath)) {
      exePath = prodExePath;
      execCwd = process.resourcesPath;
      
      // Guardamos el Excel final en la carpeta de Documentos del usuario en Windows
      const userHome = process.env.USERPROFILE || process.env.HOMEPATH || process.env.HOME;
      excelPath = path.join(userHome, 'Documents', 'leads_sin_web.xlsx');
      
      // Si la plantilla de Excel no existe en Documentos, la copiamos desde el recurso empaquetado
      const templateExcelPath = path.join(process.resourcesPath, 'leads_sin_web.xlsx');
      if (!fs.existsSync(excelPath) && fs.existsSync(templateExcelPath)) {
        try {
          fs.copyFileSync(templateExcelPath, excelPath);
        } catch (copyErr) {
          console.error("[SISTEMA] Error copiando plantilla Excel a Documentos:", copyErr);
          excelPath = templateExcelPath;
        }
      }
      console.log(`[SISTEMA] Modo Producción Activo: ExePath=${exePath}, ExcelPath=${excelPath}`);
    } else {
      console.error("[SISTEMA] Binario de producción no encontrado en resources.");
    }
  } else if (fs.existsSync(localExePath)) {
    // Si estamos en desarrollo pero existe el exe compilado
    exePath = localExePath;
    execCwd = path.dirname(localExePath);
    console.log(`[SISTEMA] Modo Desarrollo - Usando binario compilado: ${exePath}`);
  } else {
    console.log(`[SISTEMA] Modo Desarrollo - Usando entorno de desarrollo: ${devPythonPath}`);
  }

  try {
    for (let i = 0; i < keywordsList.length; i++) {
      const keyword = keywordsList[i];

      if (sessionState.aborted) {
        onProgress({ type: 'log', message: '[SISTEMA] Búsqueda detenida manualmente.', status: 'stopped' });
        return results;
      }

      onProgress({ type: 'log', message: `🔍 [${i + 1}/${keywordsList.length}] Consultando Google Maps para: "${keyword}" (Límite: ${targetLimit})` });

      // Definir argumentos según estemos usando el exe o el script de Python
      if (exePath === localExePath) {
        spawnArgs = [keyword, targetLimit];
      } else {
        spawnArgs = ['-u', devScriptPath, keyword, targetLimit];
      }

      // Ejecutamos el script y esperamos que finalice el lote de esa keyword
      await new Promise((resolve, reject) => {
        const process = spawn(exePath, spawnArgs, { cwd: execCwd });
        
        let stdoutBuffer = "";

        process.stdout.on('data', (data) => {
          stdoutBuffer += data.toString();
          const lines = stdoutBuffer.split('\n');
          stdoutBuffer = lines.pop();

          for (const line of lines) {
            const cleanLine = line.trim();
            if (!cleanLine) continue;

            if (cleanLine.includes("[OBJETIVO SIN WEB]")) {
              totalLeadsCount++;
              onProgress({
                type: 'log',
                message: cleanLine,
                leadsCount: totalLeadsCount
              });
            } else {
              onProgress({
                type: 'log',
                message: cleanLine
              });
            }
          }
        });

        process.stderr.on('data', (data) => {
          const errLine = data.toString().trim();
          if (errLine) {
            onProgress({ type: 'log', message: `[PYTHON-ERR] ${errLine}` });
          }
        });

        process.on('error', (err) => {
          onProgress({ type: 'log', message: `[ERROR-SISTEMA] Error al iniciar proceso Python: ${err.message}` });
          reject(err);
        });

        process.on('close', (code) => {
          onProgress({ type: 'log', message: `🎯 Criterio "${keyword}" completado con éxito (código de salida ${code}).` });
          resolve();
        });
        
        const abortInterval = setInterval(() => {
          if (sessionState.aborted) {
            process.kill();
            clearInterval(abortInterval);
            resolve();
          }
        }, 500);
      });
    }

    // ✅ Éxito completo
    onProgress({ 
      type: 'log', 
      message: '🏁 Prospección finalizada. Todos los leads sin web válidos fueron inyectados en la planilla \'leads_sin_web.xlsx\'.',
      status: 'finished',
      leadsCount: totalLeadsCount
    });

    // Abrir automáticamente la planilla de Excel en Windows
    exec(`start "" "${excelPath}"`, (err) => {
      if (err) {
        console.error("[SISTEMA] No se pudo abrir 'leads_sin_web.xlsx' automáticamente:", err.message);
      } else {
        console.log("[SISTEMA] Planilla de Excel abierta automáticamente.");
      }
    });
  } catch (error) {
    onProgress({
      type: 'log',
      message: `❌ Error durante el escaneo: ${error.message}`,
      status: 'finished',
      leadsCount: totalLeadsCount
    });
  }
  return results;
};
