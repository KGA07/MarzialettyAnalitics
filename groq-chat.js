// ============================================
// GROQ CHAT - INTEGRACIÓN GLOBAL CON DATOS
// El asistente recibe un resumen de lo que el
// usuario tiene cargado (js/chat-contextos.js)
// y responde con números reales.
// Modelo, tono y memoria se eligen en Configuración (C2/C3/C6).
// ============================================

// --------------------------------------------
// ESTADO DE CONEXIÓN DEL ASISTENTE (C1)
// Global y disponible aunque el chat no llegue a iniciarse.
// Un ping barato al serverless (respuesta 400 sin consumir IA)
// basta para saber si hay servicio detrás.
// --------------------------------------------
window.EstadoChat = {
  estado: 'desconocido', // 'conectado' | 'sin-conexion' | 'desconocido'
  _oyentes: [],
  suscribir(fn) { this._oyentes.push(fn); fn(this.estado); },
  _avisar() { this._oyentes.forEach(f => { try { f(this.estado); } catch (e) { /* noop */ } }); },
  async verificar() {
    let conectado = false;
    try {
      const resp = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}'
      });
      // 400 = cuerpo inválido pero el servicio RESPONDE; eso es "conectado"
      conectado = resp.ok || resp.status === 400 || resp.status === 405 || resp.status === 500;
    } catch (e) { conectado = false; }
    this.estado = conectado ? 'conectado' : 'sin-conexion';
    this._avisar();
    return conectado;
  }
};

document.addEventListener('DOMContentLoaded', () => {
  const chatToggle = document.getElementById('chatToggle');
  const chatContainer = document.getElementById('chatContainer');
  const chatClose = document.getElementById('chatClose');
  const chatInput = document.getElementById('chatInput');
  const chatSend = document.getElementById('chatSend');
  const chatMessages = document.getElementById('chatMessages');

  if (!chatToggle) return;

  const API_URL = '/api/chat';
  const MODELOS = {
    rapido: 'llama-3.1-8b-instant',     // respuestas instantáneas
    completo: 'openai/gpt-oss-120b'      // mejor análisis (default histórico)
  };

  function pref(clave, def) {
    try { return (window.MA_Prefs && MA_Prefs.get(clave)) ?? def; } catch (e) { return def; }
  }
  const modeloElegido = () => MODELOS[pref('chatModelo', 'completo')] || MODELOS.completo;
  const memoriaMax = () => Number(pref('chatMemoria', 10)) || 10;

  // Historial de la conversación (memoria persistente por sección)
  const historial = [];

  function seccionActual() {
    const r = location.pathname.toLowerCase();
    if (r.includes('dashboard')) return 'dashboard';
    if (r.includes('ventas')) return 'ventas';
    if (r.includes('costos')) return 'costos';
    if (r.includes('stock')) return 'stock';
    return 'inicio';
  }
  const CLAVE_CHAT = 'chat_' + seccionActual();

  // --------------------------------------------
  // A1: PREGUNTAS SUGERIDAS SEGÚN LA PÁGINA
  // --------------------------------------------
  function preguntasSugeridas() {
    const ruta = location.pathname;
    if (ruta.includes('dashboard')) {
      return [
        '¿Cómo cerró el mes?',
        '¿Qué sucursal vende más?',
        '¿Qué productos hay que reponer?',
        '¿Cuál es mi mejor cliente?'
      ];
    }
    if (ruta.includes('ventas')) {
      return [
        '¿Cuál fue el mes más fuerte?',
        '¿Qué clasificación vende más?',
        '¿Quiénes son mis mejores clientes?',
        '¿Qué productos lideran la venta?'
      ];
    }
    if (ruta.includes('costos')) {
      return [
        '¿Qué productos tienen margen bajo?',
        '¿Dónde gano más dinero?',
        '¿Qué conviene empujar a la venta?'
      ];
    }
    if (ruta.includes('stock')) {
      return [
        '¿Qué depósito movió más?',
        '¿Hubo más entradas o salidas?',
        '¿Qué artículos rotan menos?'
      ];
    }
    return [
      '¿Qué puedo preguntarte?',
      '¿Cómo cargo mis archivos?'
    ];
  }

  function crearChips() {
    if (!chatMessages) return;
    const cont = document.createElement('div');
    cont.className = 'chat-chips';
    preguntasSugeridas().forEach(pregunta => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chat-chip';
      b.textContent = pregunta;
      b.addEventListener('click', () => {
        chatInput.value = pregunta;
        sendMessage();
      });
      cont.appendChild(b);
    });
    chatMessages.insertAdjacentElement('afterend', cont);
  }

  // --------------------------------------------
  // A2: EXPORTAR CONVERSACIÓN
  // --------------------------------------------
  function crearBotonExportar() {
    if (!chatContainer) return;
    const header = chatContainer.querySelector('.chat-header');
    if (!header || document.getElementById('chatExportar')) return;
    const btn = document.createElement('button');
    btn.id = 'chatExportar';
    btn.className = 'chat-export';
    btn.title = 'Descargar conversación';
    btn.setAttribute('aria-label', 'Descargar conversación');
    btn.innerHTML =
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>' +
      '<polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>';
    btn.addEventListener('click', exportarConversacion);
    header.insertBefore(btn, header.querySelector('.chat-close'));
  }

  function crearBotonLimpiar() {
    if (!chatContainer) return;
    const header = chatContainer.querySelector('.chat-header');
    if (!header || document.getElementById('chatLimpiar')) return;
    const btn = document.createElement('button');
    btn.id = 'chatLimpiar';
    btn.className = 'chat-export';
    btn.title = 'Borrar conversación';
    btn.setAttribute('aria-label', 'Borrar conversación');
    btn.innerHTML =
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
      '<polyline points="3 6 5 6 21 6"></polyline>' +
      '<path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path>' +
      '<path d="M10 11v6M14 11v6"></path>' +
      '<path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path></svg>';
    btn.addEventListener('click', limpiarConversacion);
    header.insertBefore(btn, header.querySelector('.chat-close'));
  }

  function limpiarConversacion() {
    historial.length = 0;
    if (window.Persistencia) Persistencia.borrar(CLAVE_CHAT, 'chats');
    if (chatMessages) chatMessages.innerHTML = '';
  }

  function exportarConversacion() {
    const lineas = ['MARZIALETTY ANALITIC - Conversación con el asistente IA',
      'Página: ' + location.pathname,
      'Fecha: ' + new Date().toLocaleString('es-AR'),
      '========================================', ''];
    const mensajesDom = chatMessages.querySelectorAll('.message p');
    if (mensajesDom.length) {
      mensajesDom.forEach(p => {
        const esUsuario = p.closest('.user-message');
        lineas.push((esUsuario ? 'YO: ' : 'ASISTENTE: ') + p.textContent, '');
      });
    } else {
      historial.forEach(h => {
        lineas.push((h.role === 'user' ? 'YO: ' : 'ASISTENTE: ') + h.content, '');
      });
    }
    const blob = new Blob([lineas.join('\n')], { type: 'text/plain;charset=utf-8' });
    descargarBlob(blob, 'conversacion-marzialetty-' + new Date().toISOString().slice(0, 10) + '.txt');
  }

  crearChips();
  crearBotonExportar();
  crearBotonLimpiar();
  restaurarMemoria();

  // --------------------------------------------
  // PUNTO DE ESTADO DEL ASISTENTE (C1): verde si la API responde
  // --------------------------------------------
    (function initDotEstado() {
      const header = chatContainer && chatContainer.querySelector('.chat-header');
      if (!header || document.getElementById('chatEstadoDot')) return;
      const dot = document.createElement('span');
      dot.id = 'chatEstadoDot';
      dot.className = 'chat-estado-dot';
      const aplicar = (estado) => {
        if (estado === 'conectado') {
          dot.classList.add('ok'); dot.classList.remove('mal');
          dot.title = 'Asistente conectado';
        } else if (estado === 'sin-conexion') {
          dot.classList.add('mal'); dot.classList.remove('ok');
          dot.title = 'Asistente sin conexión (¿tenés internet?)';
        } else {
          dot.title = 'Verificando conexión del asistente...';
        }
      };
      header.insertBefore(dot, header.querySelector('.chat-close'));
      if (window.EstadoChat) EstadoChat.suscribir(aplicar);
    })();
    if (window.EstadoChat) EstadoChat.verificar();

  // --------------------------------------------
  // MEMORIA: la conversación sobrevive recargas (IndexedDB)
  // --------------------------------------------
  async function restaurarMemoria() {
    if (!window.Persistencia) return;
    try {
      const reg = await Persistencia.leer(CLAVE_CHAT, 'chats');
      if (reg && Array.isArray(reg.v)) {
        reg.v.forEach(m => {
          historial.push(m);
          addMessage(m.content, m.role === 'user' ? 'user' : 'bot');
        });
      }
    } catch (e) { console.warn('Sin memoria del chat:', e); }
  }

  function guardarMemoria() {
    if (!window.Persistencia) return;
    Persistencia.guardar(CLAVE_CHAT, historial.slice(-memoriaMax()), 'chats');
  }


  const PROMPT_BASE =
    'Sos el analista de datos de Marzialetty Analitic, portal BI de una pinturería ' +
    'con sucursales Las Heras y Pico Truncado. Respondés en español rioplatense.\n' +
    'REGLAS:\n' +
    '1. Usá EXCLUSIVAMENTE los datos del CONTEXTO. Nunca inventes cifras ni pidas al usuario ' +
    'datos que ya están en el contexto: si están, usalos directamente.\n' +
    '2. Cifras con formato argentino (miles con punto, decimales con coma) y unidades ($, Lts, u).\n' +
    '3. Si el dato pedido no existe en el contexto, decilo en una línea y sugerí qué archivo cargar.\n' +
    '4. Si el modo es DATOS DE EJEMPLO, aclaralo una sola vez al inicio de tu respuesta.\n' +
    '5. Para comparaciones o rankings usá listas o tablas cortas. Máximo ~200 palabras salvo que pidan detalle.';

  // Tono de las respuestas (C3): ajusta la instrucción de sistema
  const TONOS = {
    resumido: '\n6. TONO: respondé SÚPER BREVE, 1 a 3 líneas como máximo, sin preámbulos.',
    equilibrado: '',
    detallado: '\n6. TONO: podés extender la respuesta hasta ~350 palabras, con detalle, pasos o ejemplos cuando sumen.'
  };
  function promptSistema() {
    return PROMPT_BASE + (TONOS[pref('chatTono', 'equilibrado')] || '');
  }

  function construirMensajes(pregunta) {
    const mensajes = [{ role: 'system', content: promptSistema() }];
    let contexto = null;
    try {
      contexto = typeof window.obtenerContextoDatos === 'function'
        ? window.obtenerContextoDatos()
        : null;
    } catch (e) {
      console.warn('No se pudo generar el contexto de datos:', e);
    }
    if (contexto) {
      mensajes.push({
        role: 'system',
        content: 'CONTEXTO DE DATOS REALES cargados por el usuario:\n' + contexto
      });
    }
    for (const h of historial) mensajes.push(h);
    mensajes.push({ role: 'user', content: pregunta });
    return mensajes;
  }

  // Toggle chat
  chatToggle.addEventListener('click', () => {
    chatContainer.classList.toggle('active');
    if (chatContainer.classList.contains('active')) {
      chatInput.focus();
    }
  });

  // Close chat
  chatClose.addEventListener('click', () => {
    chatContainer.classList.remove('active');
  });

  // Send message
  async function sendMessage() {
    const message = chatInput.value.trim();
    if (!message) return;

    addMessage(message, 'user');
    chatInput.value = '';

    const loadingDiv = document.createElement('div');
    loadingDiv.className = 'message bot-message';
    loadingDiv.innerHTML = '<p>Analizando tus datos...</p>';
    chatMessages.appendChild(loadingDiv);
    chatMessages.scrollTop = chatMessages.scrollHeight;

    try {
      const response = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: modeloElegido(),
          messages: construirMensajes(message),
          temperature: 0.3,
          max_tokens: 1200
        })
      });

      loadingDiv.remove();

      if (!response.ok) {
        let detalle = '';
        try {
          const err = await response.json();
          detalle = err.message ? ' (' + err.message + ')' : '';
        } catch (e) { /* sin cuerpo */ }
        throw new Error('Error ' + response.status + detalle);
      }

      const data = await response.json();
      const reply = data.choices[0].message.content;
      historial.push({ role: 'user', content: message });
      historial.push({ role: 'assistant', content: reply });
      const max = memoriaMax();
      if (historial.length > max) historial.splice(0, historial.length - max);
      guardarMemoria();
      addMessage(reply, 'bot');
    } catch (error) {
      loadingDiv.remove();
      addMessage('No pude completar el análisis: ' + error.message, 'bot');
      console.error('Groq API Error:', error);
    }
  }

  function addMessage(text, sender) {
    const messageDiv = document.createElement('div');
    messageDiv.className = `message ${sender}-message`;
    const p = document.createElement('p');
    p.textContent = text; // textContent evita inyección de HTML desde la API o el usuario
    messageDiv.appendChild(p);
    chatMessages.appendChild(messageDiv);
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }

  chatSend.addEventListener('click', sendMessage);
  chatInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') sendMessage();
  });
});
