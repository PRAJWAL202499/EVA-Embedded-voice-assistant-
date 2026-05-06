require('dotenv').config();
const express = require('express');
const fs = require('fs');
const path = require('path');
const Groq = require('groq-sdk');
const { WaveFile } = require('wavefile');

const app = express();
const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

// Ensure temp directory exists
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir);

let audioChunks = [];

// Middleware for Raw Binary Data (5MB Limit)
app.use(express.raw({ type: 'application/octet-stream', limit: '5mb' }));

/**
 * CORE ROUTE: Handles Stream and AI Processing
 */
app.post('/process-audio', async (req, res) => {
    const streamMode = req.headers['x-stream-mode'];

    // 1. COLLECT CHUNKS
    if (streamMode === "active") {
        if (req.body && req.body.length > 0) {
            audioChunks.push(Buffer.from(req.body));
            return res.status(200).send("Streaming...");
        }
    } 

    // 2. END OF STREAM - START BRAIN
    if (streamMode === "end") {
        if (audioChunks.length === 0) return res.status(400).json({ error: "Silence" });

        console.log(`\n--- EVA is Processing (${audioChunks.length} chunks) ---`);
        const fullBuffer = Buffer.concat(audioChunks);
        audioChunks = []; // Clear RAM immediately

        const tempWavPath = path.join(uploadsDir, `eva_input_${Date.now()}.wav`);

        try {
            // STEP A: PCM to WAV Conversion
            let wav = new WaveFile();
            const samples = new Int16Array(fullBuffer.buffer, fullBuffer.byteOffset, fullBuffer.length / 2);
            wav.fromScratch(1, 16000, '16', samples);
            fs.writeFileSync(tempWavPath, wav.toBuffer());

            // STEP B: Speech-to-Text (Whisper Turbo)
            console.log("Transcribing...");
            const transcription = await groq.audio.transcriptions.create({
                file: fs.createReadStream(tempWavPath),
                model: "whisper-large-v3-turbo",
                language: "en" 
            });
            const userText = transcription.text;
            console.log("User:", userText);

            // STEP C: LLM Inference (Qwen 3 32B)
            console.log("Generating Reply...");

            // Read live persona config
            let evaConfig = { username: "User", persona: "You are EVA, a concise AI assistant", maxWords: 30 };
            try {
                evaConfig = JSON.parse(fs.readFileSync(path.join(__dirname, 'eva-config.json'), 'utf8'));
            } catch(e) {}

            const chatCompletion = await groq.chat.completions.create({
                messages: [
                    { 
                        role: "system", 
                        content: `${evaConfig.persona}. You are talking to ${evaConfig.username}. Responses MUST be under ${evaConfig.maxWords} words. Use plain text only.` 
                    },
                    { role: "user", content: userText }
                ],
                model: "qwen/qwen3-32b",
                reasoning_effort: "none" 
            });

            const reply = chatCompletion.choices[0].message.content;
            console.log("EVA:", reply);

            // Save to conversation history
            try {
                const histPath = path.join(__dirname, 'eva-history.json');
                let history = [];
                try { history = JSON.parse(fs.readFileSync(histPath, 'utf8')); } catch(e) {}
                history.push({ timestamp: new Date().toISOString(), userText, evaReply: reply });
                if (history.length > 500) history = history.slice(-500);
                fs.writeFileSync(histPath, JSON.stringify(history, null, 2));
            } catch(e) { console.error('History save error:', e.message); }

            // STEP D: Return JSON to ESP32
            res.status(200).json({ ai: reply });

        } catch (err) {
            console.error("Critical Error:", err.message);
            res.status(500).json({ ai: "Error: Brain fog." });
        } finally {
            // Cleanup files
            if (fs.existsSync(tempWavPath)) fs.unlinkSync(tempWavPath);
        }
    }
});

// Health check for troubleshooting
app.get('/status', (req, res) => res.json({ status: "EVA Online" }));

app.listen(3000, '0.0.0.0', () => {
    console.log("------------------------------------------");
    console.log("EVA BACKEND LIVE | PORT: 3000");
    console.log("------------------------------------------");
});