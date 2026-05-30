import { google } from 'googleapis';
import dotenv from 'dotenv';

dotenv.config();

let leadsBufferMemory = [];
const BATCH_SIZE_LIMIT = 50;

/**
 * Acumula leads en memoria RAM y los sincroniza por lotes en Google Sheets.
 * 
 * @param {Object} singleLead - Registro individual del prospecto.
 * @param {boolean} forceFlush - Forzar el vaciado del buffer inmediatamente.
 * @param {Function} onProgress - Callback para notificar logs en tiempo real.
 * @param {number} currentCount - Cantidad acumulada de leads procesados.
 */
export const saveLeadsToSheetsBatch = async (singleLead, forceFlush = false, onProgress = () => {}, currentCount = 0) => {
  if (singleLead) leadsBufferMemory.push(singleLead);

  if (leadsBufferMemory.length >= BATCH_SIZE_LIMIT || (forceFlush && leadsBufferMemory.length > 0)) {
    const totalAInyectar = leadsBufferMemory.length;
    onProgress({ type: 'log', message: `📦 [BUFFER] Sincronizando bloque masivo de ${totalAInyectar} leads con Google Cloud API...`, leadsCount: currentCount });

    const rowsToSend = [...leadsBufferMemory];
    leadsBufferMemory = [];

    const success = await saveLeadsToSheets(rowsToSend);
    if (success) {
      onProgress({ type: 'log', message: `✅ [SHEETS] Sincronización exitosa. ${totalAInyectar} registros guardados permanentemente.`, leadsCount: currentCount });
    } else {
      leadsBufferMemory = [...rowsToSend, ...leadsBufferMemory];
      onProgress({ type: 'log', message: `🚨 [ERROR BUFFER] Falla de comunicación. Bloque respaldado localmente.`, leadsCount: currentCount });
    }
  }
};

/**
 * Guarda los leads directamente en Google Sheets y aplica autoajuste de columnas y estilos premium.
 * 
 * @param {Array<Object>} leads - Lote de registros a guardar.
 * @returns {Promise<boolean>}
 */
export const saveLeadsToSheets = async (leads) => {
  if (!leads || !Array.isArray(leads) || leads.length === 0) return true;
  const spreadsheetId = process.env.GOOGLE_SHEETS_SPREADSHEET_ID;
  const keyFilePath = process.env.GOOGLE_SHEETS_CREDENTIALS_PATH;

  if (!spreadsheetId || !keyFilePath) return false;

  try {
    const auth = new google.auth.GoogleAuth({ keyFile: keyFilePath, scopes: ['https://www.googleapis.com/auth/spreadsheets'] });
    const sheets = google.sheets({ version: 'v4', auth });

    const checkResponse = await sheets.spreadsheets.values.get({ spreadsheetId, range: 'A1:E1' });
    const hasContent = checkResponse.data.values && checkResponse.data.values.length > 0;
    const spreadsheetInfo = await sheets.spreadsheets.get({ spreadsheetId });
    const sheetId = spreadsheetInfo.data.sheets[0].properties.sheetId;

    if (!hasContent) {
      console.log('[SHEETS] Inicializando hoja con estructura extendida de 5 columnas premium...');
      
      // Definición de las 5 columnas idénticas al orden profesional del video
      await sheets.spreadsheets.values.update({
        spreadsheetId, range: 'A1:E1', valueInputOption: 'USER_ENTERED',
        requestBody: { values: [['SITIO WEB / ENLACE PROSPECTO', 'CORREO ELECTRÓNICO', 'CONFIANZA', 'ESTADO DE PROSPECCIÓN', 'FECHA DE CAPTURA']] }
      });

      // Estilización completa por lote: Cabecera, fuentes, bordes y formatos condicionales
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: {
          requests: [
            { 
              repeatCell: { 
                range: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 5 }, 
                cell: { 
                  userEnteredFormat: { 
                    backgroundColor: { red: 0.09, green: 0.13, blue: 0.22 }, // Slate Oscuro #172237
                    textFormat: { bold: true, foregroundColor: { red: 1.0, green: 1.0, blue: 1.0 }, fontSize: 10, fontFamily: 'Arial' }, 
                    horizontalAlignment: 'CENTER',
                    verticalAlignment: 'MIDDLE'
                  } 
                }, 
                fields: 'userEnteredFormat(backgroundColor,textFormat,horizontalAlignment,verticalAlignment)' 
              } 
            },
            { addConditionalFormatRule: { rule: { ranges: [{ sheetId, startRowIndex: 1, startColumnIndex: 3, endColumnIndex: 4 }], booleanRule: { condition: { type: 'TEXT_EQ', values: [{ userEnteredValue: 'PROSPECTABLE' }] }, format: { backgroundColor: { red: 0.82, green: 0.98, blue: 0.90 }, textFormat: { foregroundColor: { red: 0.02, green: 0.37, blue: 0.27 }, bold: true } } } }, index: 0 } },
            { addConditionalFormatRule: { rule: { ranges: [{ sheetId, startRowIndex: 1, startColumnIndex: 3, endColumnIndex: 4 }], booleanRule: { condition: { type: 'TEXT_EQ', values: [{ userEnteredValue: 'REVISAR' }] }, format: { backgroundColor: { red: 1.0, green: 0.95, blue: 0.78 }, textFormat: { foregroundColor: { red: 0.57, green: 0.25, blue: 0.05 }, bold: true } } } }, index: 1 } },
            { addConditionalFormatRule: { rule: { ranges: [{ sheetId, startRowIndex: 1, startColumnIndex: 3, endColumnIndex: 4 }], booleanRule: { condition: { type: 'TEXT_EQ', values: [{ userEnteredValue: 'REJECTED' }] }, format: { backgroundColor: { red: 1.0, green: 0.88, blue: 0.88 }, textFormat: { foregroundColor: { red: 0.6, green: 0.1, blue: 0.1 }, bold: true } } } }, index: 2 } }
          ]
        }
      });
    }

    // Mapeamos los datos para inyectar en las 5 columnas correspondientes
    const values = leads.map(lead => [
      lead.url, 
      lead.email, 
      'HIGH', 
      lead.status, 
      new Date().toLocaleDateString('es-AR')
    ]);

    // Añadir las nuevas filas a la hoja de cálculo
    await sheets.spreadsheets.values.append({ 
      spreadsheetId, 
      range: 'A:E', 
      valueInputOption: 'USER_ENTERED', 
      insertDataOption: 'INSERT_ROWS', 
      requestBody: { values } 
    });

    // ✅ EJECUCIÓN POST-VOLCADO: Forzar el auto-ajuste de ancho de columnas dinámico
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: {
        requests: [
          {
            autoResizeDimensions: {
              dimensions: {
                sheetId: sheetId,
                dimension: 'COLUMNS',
                startIndex: 0,
                endIndex: 5
              }
            }
          }
        ]
      }
    });

    console.log(`[GOOGLE_SHEETS_SUCCESS] Registradas ${values.length} filas con auto-ajuste visual de columnas completado.`);
    return true;
  } catch (error) {
    console.error('[GOOGLE_SHEETS_API_ERROR]', error.message);
    return false;
  }
};