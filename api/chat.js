export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method Not Allowed' });
  }

  // La clave NUNCA va en el código: se configura como variable de entorno
  // GROQ_API_KEY en Vercel -> Project Settings -> Environment Variables.
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ message: 'GROQ_API_KEY no configurada en el servidor.' });
  }

  // Validación básica del cuerpo para evitar abuso.
  // El contexto de datos del usuario puede superar los 4KB, se permite hasta 16KB por mensaje.
  const { messages } = req.body || {};
  if (!Array.isArray(messages) || !messages.length ||
      messages.length > 24 ||
      messages.some(m => typeof m?.content !== 'string' || m.content.length > 16000)) {
    return res.status(400).json({ message: 'Cuerpo de la solicitud inválido.' });
  }

  // El modelo lo elige el usuario en Configuración; solo se aceptan los
  // de la lista blanca y cualquier valor raro cae al default.
  const MODELOS = new Set(['openai/gpt-oss-120b', 'llama-3.1-8b-instant']);
  const model = MODELOS.has(req.body?.model) ? req.body.model : 'openai/gpt-oss-120b';

  const API_URL = 'https://api.groq.com/openai/v1/chat/completions';

  try {
    const response = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        temperature: 0.35,
        max_tokens: 1200,
        messages
      })
    });

    if (!response.ok) {
      throw new Error(`API error: ${response.status}`);
    }

    const data = await response.json();
    res.status(200).json(data);
  } catch (error) {
    res.status(500).json({ message: 'Error comunicando con Groq', error: error.message });
  }
}
