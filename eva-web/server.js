require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const express = require('express');
const path = require('path');
const fs = require('fs');
const http = require('http');

const app = express();
const PORT = 4000;
const BACKEND_URL = 'http://localhost:3000';

// Config paths
const CONFIG_PATH = path.join(__dirname, '..', 'eva-config.json');
const HISTORY_PATH = path.join(__dirname, '..', 'eva-history.json');

// Middleware
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve fonts from parent public/fonts too
app.use('/fonts', express.static(path.join(__dirname, '..', 'public', 'fonts')));

// --- Helper Functions ---
function readConfig() {
    try {
        return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
    } catch (e) {
        return { username: 'User', persona: 'You are EVA, a concise AI assistant', maxWords: 30 };
    }
}

function writeConfig(config) {
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2));
}

function readHistory() {
    try {
        return JSON.parse(fs.readFileSync(HISTORY_PATH, 'utf8'));
    } catch (e) {
        return [];
    }
}

function clearHistory() {
    fs.writeFileSync(HISTORY_PATH, '[]');
}

// SSE clients for live feed
let sseClients = [];

// Watch history file for changes (live feed)
let lastHistorySize = 0;
setInterval(() => {
    try {
        const history = readHistory();
        if (history.length > lastHistorySize) {
            const newEntries = history.slice(lastHistorySize);
            sseClients.forEach(res => {
                newEntries.forEach(entry => {
                    res.write(`data: ${JSON.stringify(entry)}\n\n`);
                });
            });
            lastHistorySize = history.length;
        }
    } catch (e) {}
}, 2000);

// --- ROUTES ---

// Dashboard Home
app.get('/', (req, res) => {
    const config = readConfig();
    const history = readHistory();
    res.render('index', {
        page: 'home',
        config,
        totalConversations: history.length,
        lastConversation: history.length > 0 ? history[history.length - 1] : null
    });
});

// Personalisation
app.get('/personalisation', (req, res) => {
    const config = readConfig();
    res.render('personalisation', { page: 'personalisation', config });
});

app.post('/personalisation', (req, res) => {
    const { username, persona } = req.body;
    const config = {
        username: username || 'User',
        persona: persona || 'You are EVA, a concise AI assistant',
        maxWords: 30
    };
    writeConfig(config);
    res.json({ success: true, config });
});

// Device Status
app.get('/device', (req, res) => {
    res.render('device', { page: 'device' });
});

app.get('/api/device-status', async (req, res) => {
    const start = Date.now();
    try {
        const response = await fetch(`${BACKEND_URL}/status`);
        const data = await response.json();
        res.json({
            online: true,
            responseTime: Date.now() - start,
            data,
            timestamp: new Date().toISOString()
        });
    } catch (e) {
        res.json({
            online: false,
            responseTime: null,
            error: e.message,
            timestamp: new Date().toISOString()
        });
    }
});

// Live Interaction Panel
app.get('/interact', (req, res) => {
    const history = readHistory();
    const recentHistory = history.slice(-20);
    res.render('interact', { page: 'interact', recentHistory });
});

// SSE Feed
app.get('/interact/feed', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    sseClients.push(res);
    req.on('close', () => {
        sseClients = sseClients.filter(c => c !== res);
    });
});

// Send text to EVA (browser test)
app.post('/interact/send', async (req, res) => {
    const { message } = req.body;
    if (!message) return res.status(400).json({ error: 'Empty message' });

    const config = readConfig();
    try {
        const Groq = require('groq-sdk');
        const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

        const chatCompletion = await groq.chat.completions.create({
            messages: [
                {
                    role: "system",
                    content: `${config.persona}. You are talking to ${config.username}. Responses MUST be under ${config.maxWords} words. Use plain text only.`
                },
                { role: "user", content: message }
            ],
            model: "qwen/qwen3-32b",
            reasoning_effort: "none"
        });

        const reply = chatCompletion.choices[0].message.content;

        // Save to history
        const history = readHistory();
        history.push({ timestamp: new Date().toISOString(), userText: message, evaReply: reply });
        if (history.length > 500) history.splice(0, history.length - 500);
        fs.writeFileSync(HISTORY_PATH, JSON.stringify(history, null, 2));

        res.json({ success: true, reply, timestamp: new Date().toISOString() });
    } catch (e) {
        console.error('Interact error:', e.message);
        res.status(500).json({ error: 'EVA brain failed: ' + e.message });
    }
});

// History
app.get('/history', (req, res) => {
    const history = readHistory().reverse();
    res.render('history', { page: 'history', history });
});

app.post('/history/clear', (req, res) => {
    clearHistory();
    lastHistorySize = 0;
    res.json({ success: true });
});

app.listen(PORT, () => {
    console.log("==========================================");
    console.log(`  EVA DASHBOARD LIVE | http://localhost:${PORT}`);
    console.log("==========================================");
});
