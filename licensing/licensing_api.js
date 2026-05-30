/**
 * INSTRUCCIONES DE INSTALACIÓN (100% GRATIS):
 * 
 * 1. Creá una Planilla de Google Sheets en tu Google Drive.
 * 2. Renombrá la primera pestaña como "Licencias".
 * 3. En la primera fila, agregá estas cabeceras:
 *    Columna A: Licencia
 *    Columna B: Estado
 *    Columna C: DeviceID
 *    Columna D: FechaActivacion
 * 
 * 4. En el menú superior, andá a: Extensiones -> Apps Script.
 * 5. Borrá todo lo que haya en el editor y pegá este código completo.
 * 6. Hacé clic en "Guardar" (icono de disquete).
 * 7. Hacé clic en el botón azul "Implementar" (Deploy) -> "Nueva implementación" (New deployment).
 * 8. Hacé clic en el engranaje de configuración y seleccioná "Aplicación web".
 * 9. Configuración requerida:
 *    - Descripción: Servidor de Licencias SWS
 *    - Ejecutar como: Yo (tu correo)
 *    - Quién tiene acceso: Cualquiera (Anyone)
 * 10. Hacé clic en "Implementar", autorizá los permisos y COPIÁ la URL de la aplicación web generada.
 *     (Esa URL la pegaremos en el código de React para hacer las validaciones).
 */

function doGet(e) {
  // Manejador de CORS para peticiones preflight/fetch
  return processRequest(e);
}

function doPost(e) {
  return processRequest(e);
}

function processRequest(e) {
  var params = e.parameter;
  var action = params.action; // 'activate' o 'check'
  var key = params.key;       // Clave de licencia
  var deviceId = params.deviceId; // Motherboard UUID único

  var result = {
    success: false,
    message: "Solicitud no procesada"
  };

  if (!action || !key || !deviceId) {
    result.message = "Parámetros incompletos. Se requiere action, key y deviceId.";
    return jsonResponse(result);
  }

  // 1. Obtener la hoja de cálculo activa
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Licencias");
  if (!sheet) {
    result.message = "Error interno: No se encontró la hoja llamada 'Licencias'.";
    return jsonResponse(result);
  }

  var data = sheet.getDataRange().getValues();
  var foundRowIndex = -1;

  // Buscar la licencia en la primera columna (empezando en la fila 2 para saltar cabeceras)
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]).trim().toLowerCase() === key.trim().toLowerCase()) {
      foundRowIndex = i + 1; // +1 porque las filas de Sheets son base 1
      break;
    }
  }

  if (foundRowIndex === -1) {
    result.message = "La clave de licencia ingresada no es válida o no existe.";
    return jsonResponse(result);
  }

  var currentStatus = String(sheet.getRange(foundRowIndex, 2).getValue()).trim();
  var currentDeviceId = String(sheet.getRange(foundRowIndex, 3).getValue()).trim();

  // --- ACCIÓN: ACTIVAR ---
  if (action === "activate") {
    // Si ya está activada en este mismo dispositivo
    if (currentDeviceId === deviceId) {
      result.success = true;
      result.message = "Licencia ya activa en este dispositivo.";
      return jsonResponse(result);
    }
    
    // Si está activa en otro dispositivo (intento de piratería/compartir clave)
    if (currentDeviceId !== "" && currentDeviceId !== "-") {
      result.success = false;
      result.message = "Esta clave de licencia ya está asociada a otra computadora.";
      return jsonResponse(result);
    }

    // Registrar la activación vinculada a este hardware
    sheet.getRange(foundRowIndex, 2).setValue("Activada");
    sheet.getRange(foundRowIndex, 3).setValue(deviceId);
    sheet.getRange(foundRowIndex, 4).setValue(new Date());

    result.success = true;
    result.message = "Licencia activada con éxito en este dispositivo.";
    return jsonResponse(result);
  }

  // --- ACCIÓN: VALIDAR / CHECK ---
  if (action === "check") {
    if (currentDeviceId === deviceId) {
      result.success = true;
      result.message = "Licencia válida.";
      return jsonResponse(result);
    } else {
      result.success = false;
      result.message = "Acceso denegado. Licencia no vinculada a este hardware.";
      return jsonResponse(result);
    }
  }

  result.message = "Acción no reconocida.";
  return jsonResponse(result);
}

// Devuelve un Output formateado como JSON con soporte para CORS
function jsonResponse(data) {
  var output = ContentService.createTextOutput(JSON.stringify(data));
  output.setMimeType(ContentService.MimeType.JSON);
  return output;
}
