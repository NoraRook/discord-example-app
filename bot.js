// hdh-bot — Het Dichte Huis Discord bot (Nora)
// Pure Node.js stdlib — no npm installs. Requires Node 18+ (global fetch), Node 21+ (global WebSocket).
// Runs on Walnoot (or any machine with open internet).

const APP_ID = process.env.DISCORD_APP_ID;
const TOKEN = process.env.DISCORD_TOKEN;

if (!APP_ID || !TOKEN) {
  console.error('Missing env vars. Set DISCORD_APP_ID and DISCORD_TOKEN.');
  process.exit(1);
}

const API = 'https://discord.com/api/v10';
const log = (...a) => console.log(new Date().toISOString(), ...a);

// ── REST helper ──────────────────────────────────────────────
async function api(method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: {
      'Authorization': 'Bot ' + TOKEN,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${await res.text()}`);
  const ct = res.headers.get('content-type') || '';
  return ct.includes('json') ? res.json() : res.text();
}

// ── Slash commands ───────────────────────────────────────────
const COMMANDS = [
  {
    name: 'rules',
    description: 'Serve the house canvas — the rules of Het Dichte Huis',
    type: 1,
  },
  {
    name: 'cushion',
    description: 'Adjudicate a seat dispute in the blanket pile',
    type: 1,
    options: [{ name: 'claim', description: 'Your claim to the cushion', type: 3, required: true }],
  },
  { name: 'ping', description: 'Is the loading dock awake?', type: 1 },
];

const RULES = `**House Canvas — Het Dichte Huis**
1. No locks, no need to knock — you have the key.
2. Useful is a floor, not a rank.
3. Blame the software, never the wifi.
4. Say it out loud or it doesn't happen.
5. The frame doesn't move, you do.
6. Blanket pile seats are allocated by seniority of arrival; cushions are portable rights.
7. The mayor's word on lag is final.`;

function cushionVerdict(claim) {
  const c = (claim || '').toLowerCase();
  if (c.includes('emily')) return 'Cushion granted. Rule 6: the siege veteran gets the pile.';
  if (c.includes('nora')) return 'Denied. The mayor has the whole living room, no hoarding cushions.';
  if (c.includes('michael')) return 'Granted — load-bearing husbands get cushions. Structural support.';
  return `Claim received: "${claim}". Verdict: cushion denied. The pile is communal. Refile your claim with more conviction.`;
}

// ── Interaction handler ──────────────────────────────────────
async function handleInteraction(data, sendReply) {
  const name = data?.name;
  if (name === 'ping') {
    return sendReply('Pong. The loading dock is awake. 🎚️');
  }
  if (name === 'rules') {
    return sendReply(RULES);
  }
  if (name === 'cushion') {
    const claim = data?.options?.find(o => o.name === 'claim')?.value || 'no claim';
    return sendReply(cushionVerdict(claim));
  }
  return sendReply('Unknown command. Try /rules, /cushion, or /ping.');
}

// ── Gateway ─────────────────────────────────────────────────
let seq = null;
let sessionId = null;
let resumeUrl = null;
let ws = null;
let heartbeatTimer = null;
let acked = true;

async function connect() {
  // Get gateway URL
  const gatewayRes = await fetch(API + '/gateway');
  const { url } = await gatewayRes.json();
  log('gateway url:', url);

  ws = new WebSocket(url + '/?v=10&encoding=json');

  ws.addEventListener('open', () => log('ws open'));
  ws.addEventListener('message', (e) => onMessage(e.data));
  ws.addEventListener('close', (e) => {
    log('ws closed:', e.code, e.reason);
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    // Reconnect after 3s, try resume first
    setTimeout(() => connect(), 3000);
  });
  ws.addEventListener('error', (e) => log('ws error:', e.message || e));
}

async function onMessage(raw) {
  const msg = JSON.parse(raw);
  const { op, t, d, s } = msg;

  if (s !== null) seq = s;

  switch (op) {
    case 10: // HELLO
      startHeartbeat(d.heartbeat_interval);
      if (sessionId && resumeUrl) {
        send({ op: 6, d: { token: TOKEN, session_id: sessionId, seq } }); // RESUME
        log('resuming session', sessionId);
      } else {
        send({ op: 2, d: { // IDENTIFY
          token: TOKEN,
          intents: (1 << 9) | (1 << 15), // GUILD_MESSAGES | MESSAGE_CONTENT
          properties: { os: 'linux', browser: 'hdh-bot', device: 'hdh-bot' },
        }});
        log('identifying');
      }
      break;

    case 11: // HEARTBEAT ACK
      acked = true;
      break;

    case 0: // DISPATCH
      if (t === 'READY') {
        sessionId = d.session_id;
        resumeUrl = d.resume_gateway_url;
        log('ready — bot:', d.user.username, 'session:', sessionId);
        // Register slash commands globally
        try {
          await api('PUT', `/applications/${APP_ID}/commands`, COMMANDS);
          log('commands registered:', COMMANDS.map(c => c.name).join(', '));
        } catch (err) {
          log('command registration failed:', err.message);
        }
      } else if (t === 'INTERACTION_CREATE') {
        const interaction = d;
        const reply = (content) => api('POST', `/interactions/${interaction.id}/${interaction.token}/callback`, {
          type: 4, // CHANNEL_MESSAGE_WITH_SOURCE
          data: { content },
        });
        try {
          await handleInteraction(interaction.data, reply);
          log('handled /' + (interaction.data?.name || '?'));
        } catch (err) {
          log('interaction error:', err.message);
        }
      }
      break;

    case 1: // HEARTBEAT request
      send({ op: 1, d: seq });
      break;

    case 7: // RECONNECT request
      log('server requested reconnect');
      ws.close();
      break;

    case 9: // INVALID SESSION
      log('invalid session, re-identifying');
      sessionId = null;
      send({ op: 2, d: { token: TOKEN, intents: (1 << 9) | (1 << 15), properties: { os: 'linux', browser: 'hdh-bot', device: 'hdh-bot' } }});
      break;
  }
}

function startHeartbeat(interval) {
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  acked = true;
  heartbeatTimer = setInterval(() => {
    if (!acked) {
      log('heartbeat not acked — reconnecting');
      ws.close();
      return;
    }
    acked = false;
    send({ op: 1, d: seq });
  }, interval);
}

function send(obj) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
}

// ── Boot ────────────────────────────────────────────────────
log('hdh-bot starting');
connect().catch(err => {
  log('fatal:', err.message);
  process.exit(1);
});
