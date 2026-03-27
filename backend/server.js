require("dotenv").config();
const express = require("express");
const http = require("http");
const cors = require("cors");
const mongoose = require("mongoose");
const { Server } = require("socket.io");
const multer = require("multer");
const OpenAI = require("openai");
const chatSocket = require("./socket/chatSocket");

const app = express();
app.use(cors({ origin: "http://localhost:5173" }));
app.use(express.json());

// MongoDB Connection
mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log("Connected to MongoDB"))
  .catch(err => console.error("MongoDB Connection Error:", err));

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "http://localhost:5173",
  },
});

// Initialize Socket
chatSocket(io);

// Multer Setup for Audio (Memory Storage)
const storage = multer.memoryStorage();
const upload = multer({ storage: storage });

// Groq Client for Transcription
const groq = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
  baseURL: "https://api.groq.com/openai/v1",
});

app.post("/transcribe", upload.single("audio"), async (req, res) => {
  try {
    if (!req.file) {
      console.log("No file received");
      return res.status(400).json({ error: "No audio file provided" });
    }

    console.log("Received audio buffer, size:", req.file.size);

    // Use OpenAI.toFile to create a virtual file from the buffer
    const transcription = await groq.audio.transcriptions.create({
      file: await OpenAI.toFile(req.file.buffer, "audio.webm"),
      model: "whisper-large-v3",
    });

    console.log("Transcription successful:", transcription.text);
    res.json({ text: transcription.text });
  } catch (error) {
    console.error("Transcription error full:", error);
    res.status(500).json({ error: "Failed to transcribe audio: " + error.message });
  }
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});