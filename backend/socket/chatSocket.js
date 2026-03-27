const Message = require("../models/Message");
const Conversation = require("../models/Conversation");
const { streamResponse } = require("../utils/openai");

const chatSocket = (io) => {
  io.on("connection", (socket) => {
    console.log("New client connected:", socket.id);

    socket.on("sendMessage", async ({ userId, text }) => {
      try {
        if (!text) return;

        // 🔹 find/create conversation
        let convo = await Conversation.findOne({ userId });
        if (!convo) {
          convo = await Conversation.create({ userId });
        }

        // 🔹 save user message
        await Message.create({
          conversationId: convo._id,
          role: "user",
          content: text,
        });

        // 🔹 get last messages (context)
        const history = await Message.find({ conversationId: convo._id })
          .sort({ createdAt: 1 })
          .limit(10);

        const messages = history.map(m => ({
          role: m.role,
          content: m.content,
        }));

        // 🔹 Emit typing event
        socket.emit("botTyping", { isTyping: true });

        // 🔹 stream AI response
        let fullReply = "";

        await streamResponse(messages, (token) => {
          fullReply += token;
          socket.emit("botToken", token);
        });

        // 🔹 save AI reply
        await Message.create({
          conversationId: convo._id,
          role: "assistant",
          content: fullReply,
        });

        socket.emit("botEnd");
      } catch (error) {
        console.error("Socket Message Error:", error);
        socket.emit("error", { message: "Something went wrong. Please try again." });
        socket.emit("botEnd");
      }
    });

    socket.on("disconnect", () => {
      console.log("Client disconnected:", socket.id);
    });
  });
};

module.exports = chatSocket;