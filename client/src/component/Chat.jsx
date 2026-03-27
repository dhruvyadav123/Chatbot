import { useEffect, useRef, useState, useCallback } from "react";
import { io } from "socket.io-client";
import { Send, Bot, User, Mic, MicOff, Settings, Trash2, Download, Copy, Check } from "lucide-react";

// ✅ Original socket — bilkul same
const socket = io("http://localhost:5000", {
  transports: ["websocket"],
  reconnection: true,
  reconnectionAttempts: 5,
  reconnectionDelay: 1000,
});

export default function Chat() {
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState([]);
  const [stream, setStream] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [isConnected, setIsConnected] = useState(true);
  const [isRecording, setIsRecording] = useState(false);
  const [copiedId, setCopiedId] = useState(null);
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const userId = useRef(`user_${Math.random().toString(36).substr(2, 9)}`).current;
  const streamRef = useRef("");

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, stream, scrollToBottom]);

  // ✅ KEY FIX: [] — listeners sirf mount par ek baar register hote hain
  // Pehle [stream] tha jis se har token par re-register hota tha aur response miss hota tha
  useEffect(() => {
    socket.on("connect", () => {
      setIsConnected(true);
      console.log("Connected to server");
    });

    socket.on("disconnect", () => {
      setIsConnected(false);
    });

    socket.on("botTyping", ({ isTyping }) => {
      setIsTyping(isTyping);
    });

    socket.on("botToken", (token) => {
      // ✅ streamRef use karo — closure issue nahi hoga
      streamRef.current = streamRef.current + token;
      setStream(streamRef.current);
      setIsTyping(false);
    });

    socket.on("botEnd", () => {
      const fullContent = streamRef.current;
      if (fullContent) {
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content: fullContent,
            timestamp: new Date().toISOString(),
            id: Date.now(),
          },
        ]);
        setStream("");
        streamRef.current = "";
      }
      setIsTyping(false);
    });

    socket.on("error", (error) => {
      console.error("Socket error:", error);
      setMessages((prev) => [
        ...prev,
        {
          role: "system",
          content: "⚠️ Error: " + error.message,
          timestamp: new Date().toISOString(),
          id: Date.now(),
          isError: true,
        },
      ]);
    });

    return () => {
      socket.off("connect");
      socket.off("disconnect");
      socket.off("botTyping");
      socket.off("botToken");
      socket.off("botEnd");
      socket.off("error");
    };
  }, []); // ✅ FIXED

  const sendMessage = useCallback(async () => {
    if (!input.trim()) return;

    const userMessage = {
      role: "user",
      content: input,
      timestamp: new Date().toISOString(),
      id: Date.now(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    inputRef.current?.focus();

    try {
      socket.emit("sendMessage", {
        userId,
        text: input,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      console.error("Error sending message:", error);
      setMessages((prev) => [
        ...prev,
        {
          role: "system",
          content: "⚠️ Failed to send message. Please try again.",
          timestamp: new Date().toISOString(),
          id: Date.now(),
          isError: true,
        },
      ]);
    }
  }, [input, userId]);

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];

      recorder.ondataavailable = (e) => {
        audioChunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        const blob = new Blob(audioChunksRef.current, { type: "audio/webm" });
        const formData = new FormData();
        formData.append("audio", blob);

        try {
          const res = await fetch("http://localhost:5000/transcribe", {
            method: "POST",
            body: formData,
          });
          const data = await res.json();
          if (data.text) {
            const transcribedMessage = {
              role: "user",
              content: data.text,
              timestamp: new Date().toISOString(),
              id: Date.now(),
              isTranscribed: true,
            };
            setMessages((prev) => [...prev, transcribedMessage]);
            socket.emit("sendMessage", {
              userId,
              text: data.text,
              timestamp: new Date().toISOString(),
            });
          }
        } catch (err) {
          console.error("Transcription error:", err);
          setMessages((prev) => [
            ...prev,
            {
              role: "system",
              content: "⚠️ Failed to transcribe audio. Please try again.",
              timestamp: new Date().toISOString(),
              id: Date.now(),
              isError: true,
            },
          ]);
        }
        stream.getTracks().forEach((t) => t.stop());
      };

      recorder.start();
      setIsRecording(true);
    } catch (error) {
      console.error("Microphone access error:", error);
      setMessages((prev) => [
        ...prev,
        {
          role: "system",
          content: "⚠️ Could not access microphone. Please check permissions.",
          timestamp: new Date().toISOString(),
          id: Date.now(),
          isError: true,
        },
      ]);
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  };

  const copyToClipboard = async (content, id) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch (error) {
      console.error("Copy failed:", error);
    }
  };

  const clearConversation = () => {
    if (window.confirm("Are you sure you want to clear all messages?")) {
      setMessages([]);
      setStream("");
      streamRef.current = "";
      socket.emit("clearConversation", { userId });
    }
  };

  const downloadConversation = () => {
    const conversation = messages.map((m) => ({
      role: m.role,
      content: m.content,
      timestamp: m.timestamp,
    }));
    const blob = new Blob([JSON.stringify(conversation, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `dhruv_ai_${new Date().toISOString()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const formatTime = (timestamp) => {
    if (!timestamp) return "";
    return new Date(timestamp).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700&family=Nunito:wght@400;500;600;700&display=swap');

        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

        :root {
          --p:        #a83232;
          --p-lt:     #c94f4f;
          --p-dk:     #7a2323;
          --p-xdk:    #2e0d0d;
          --ac:       #e89090;
          --ac2:      #f5c6c6;
          --glow:     rgba(168,50,50,0.4);
          --bg:       #0d0808;
          --bg2:      #180e0e;
          --bg3:      #100909;
          --txt:      #f5eaea;
          --muted:    #9a7070;
          --bdr:      rgba(168,50,50,0.28);
          --u-grad:   linear-gradient(135deg,#a83232,#c94f4f);
          --bot-bg:   #1c1010;
        }

        body { background:var(--bg); font-family:'Nunito',sans-serif; color:var(--txt); }

        .root {
          display:flex; flex-direction:column;
          height:100dvh; background:var(--bg);
          overflow:hidden; position:relative;
        }

        /* ambient orbs */
        .root::before {
          content:''; position:fixed;
          top:-15%; left:-10%; width:55vmax; height:55vmax;
          background:radial-gradient(circle,rgba(168,50,50,0.13) 0%,transparent 70%);
          pointer-events:none; z-index:0;
          animation:drift 14s ease-in-out infinite alternate;
        }
        .root::after {
          content:''; position:fixed;
          bottom:-10%; right:-10%; width:45vmax; height:45vmax;
          background:radial-gradient(circle,rgba(201,79,79,0.09) 0%,transparent 70%);
          pointer-events:none; z-index:0;
          animation:drift 18s ease-in-out infinite alternate-reverse;
        }
        @keyframes drift { to { transform:translate(4vw,4vh) scale(1.07); } }

        /* HEADER */
        .hdr {
          position:relative; z-index:10; flex-shrink:0;
          background:linear-gradient(135deg,var(--p-xdk) 0%,#180a0a 60%,var(--p-xdk) 100%);
          border-bottom:1px solid var(--bdr);
          padding:.85rem 1.1rem;
          display:flex; align-items:center; justify-content:space-between; gap:.8rem;
          box-shadow:0 4px 28px rgba(168,50,50,0.22);
        }
        .hdr-l { display:flex; align-items:center; gap:.7rem; min-width:0; }

        .logo { position:relative; width:42px; height:42px; flex-shrink:0; }
        .logo::before {
          content:''; position:absolute; inset:-2px; border-radius:50%;
          background:conic-gradient(var(--ac2),var(--p),var(--p-lt),var(--ac2));
          animation:spin 4s linear infinite;
        }
        @keyframes spin { to { transform:rotate(360deg); } }
        .logo-c {
          position:absolute; inset:2px; border-radius:50%;
          background:var(--p-xdk); z-index:1;
          display:flex; align-items:center; justify-content:center;
        }
        .logo-c svg { width:19px; height:19px; color:var(--ac); }

        .hdr-name {
          font-family:'Cinzel',serif; font-weight:700;
          font-size:clamp(.9rem,3.5vw,1.22rem);
          background:linear-gradient(135deg,var(--ac2),var(--p-lt),var(--ac));
          -webkit-background-clip:text; -webkit-text-fill-color:transparent; background-clip:text;
          letter-spacing:.07em; white-space:nowrap;
        }
        .hdr-st {
          display:flex; align-items:center; gap:.32rem;
          font-size:.67rem; color:var(--muted); margin-top:1px;
        }
        .dot {
          width:6px; height:6px; border-radius:50%;
          background:#4ade80; box-shadow:0 0 5px #4ade80;
          animation:blink 2s ease-in-out infinite;
        }
        .dot.off { background:#f87171; box-shadow:0 0 5px #f87171; }
        @keyframes blink { 0%,100%{opacity:1;} 50%{opacity:.35;} }

        .hdr-r { display:flex; align-items:center; gap:.32rem; flex-shrink:0; }
        .ibtn {
          width:33px; height:33px; border-radius:9px;
          background:rgba(168,50,50,0.1); border:1px solid var(--bdr);
          color:var(--ac); display:flex; align-items:center; justify-content:center;
          cursor:pointer; transition:all .17s;
        }
        .ibtn:hover {
          background:rgba(168,50,50,0.28); border-color:var(--p-lt);
          transform:translateY(-1px); box-shadow:0 4px 13px var(--glow);
        }

        /* CHAT */
        .chat {
          flex:1; overflow-y:auto; padding:1rem;
          position:relative; z-index:2; scroll-behavior:smooth;
        }
        .chat::-webkit-scrollbar { width:3px; }
        .chat::-webkit-scrollbar-thumb { background:var(--p); border-radius:2px; }

        .ci {
          max-width:800px; margin:0 auto;
          display:flex; flex-direction:column; gap:.85rem;
        }

        /* WELCOME */
        .wel {
          display:flex; flex-direction:column; align-items:center;
          justify-content:center; min-height:55vh;
          text-align:center; padding:1.5rem;
          animation:fup .7s ease forwards;
        }
        @keyframes fup { from{opacity:0;transform:translateY(16px);} to{opacity:1;transform:translateY(0);} }

        .worb { position:relative; width:84px; height:84px; margin-bottom:1.3rem; }
        .worb-r {
          position:absolute; inset:0; border-radius:50%;
          background:conic-gradient(var(--ac2),var(--p),var(--p-lt),var(--ac2));
          animation:spin 5s linear infinite;
        }
        .worb-c {
          position:absolute; inset:3px; border-radius:50%;
          background:radial-gradient(circle,var(--p-dk),var(--p-xdk));
          display:flex; align-items:center; justify-content:center;
          box-shadow:inset 0 2px 10px rgba(0,0,0,.5);
        }
        .worb-c svg { width:34px; height:34px; color:var(--ac); filter:drop-shadow(0 0 8px var(--glow)); }

        .wtitle {
          font-family:'Cinzel',serif; font-weight:700;
          font-size:clamp(1.3rem,5vw,1.95rem);
          background:linear-gradient(135deg,var(--ac2),var(--p-lt),var(--ac));
          -webkit-background-clip:text; -webkit-text-fill-color:transparent; background-clip:text;
          margin-bottom:.42rem;
        }
        .wdesc {
          color:var(--muted); font-size:clamp(.78rem,2.4vw,.9rem);
          max-width:340px; line-height:1.6; margin-bottom:1.3rem;
        }
        .chips { display:flex; flex-wrap:wrap; gap:.42rem; justify-content:center; }
        .chip {
          padding:.42rem .85rem;
          background:rgba(168,50,50,0.1); border:1px solid var(--bdr);
          border-radius:100px; color:var(--ac);
          font-size:.76rem; font-family:'Nunito',sans-serif; font-weight:600;
          cursor:pointer; transition:all .17s;
        }
        .chip:hover {
          background:rgba(168,50,50,0.28); border-color:var(--p-lt);
          transform:translateY(-2px); box-shadow:0 5px 15px var(--glow); color:var(--ac2);
        }

        /* MESSAGES */
        .row {
          display:flex; align-items:flex-end; gap:.52rem;
          animation:min .28s ease forwards;
        }
        @keyframes min { from{opacity:0;transform:translateY(7px);} to{opacity:1;transform:translateY(0);} }
        .row.u { flex-direction:row-reverse; }

        .av {
          width:31px; height:31px; border-radius:50%; flex-shrink:0;
          display:flex; align-items:center; justify-content:center;
        }
        .av.ua { background:var(--u-grad); box-shadow:0 3px 11px var(--glow); }
        .av.ba { background:var(--bg2); border:1.5px solid var(--bdr); }
        .av svg { width:14px; height:14px; color:#fff; }
        .av.ba svg { color:var(--ac); }

        .mw { display:flex; flex-direction:column; gap:2px; max-width:min(74vw,530px); }
        .row.u .mw { align-items:flex-end; }

        .bub {
          padding:.68rem .92rem; border-radius:1rem;
          font-size:clamp(.79rem,2.4vw,.89rem); line-height:1.65;
          white-space:pre-wrap; word-break:break-word;
        }
        .bub.ub {
          background:var(--u-grad); color:#fff;
          border-bottom-right-radius:.25rem;
          box-shadow:0 5px 17px var(--glow);
        }
        .bub.bb {
          background:var(--bot-bg); color:var(--txt);
          border:1px solid var(--bdr); border-bottom-left-radius:.25rem;
          box-shadow:0 3px 13px rgba(0,0,0,.28);
        }
        .bub.sb {
          background:rgba(251,191,36,.07); border:1px solid rgba(251,191,36,.22);
          color:#fbbf24; border-radius:.72rem;
        }
        .mtag { font-size:.67rem; opacity:.65; margin-left:4px; }

        .meta { display:flex; align-items:center; gap:.32rem; padding:0 .22rem; }
        .ts { font-size:.64rem; color:var(--muted); }
        .cp {
          background:none; border:none; cursor:pointer;
          color:var(--muted); padding:2px;
          display:flex; align-items:center; transition:color .17s;
        }
        .cp:hover { color:var(--ac); }
        .cp svg { width:10px; height:10px; }

        /* TYPING */
        .dots { display:flex; gap:4px; padding:.68rem .92rem; }
        .dots span {
          width:7px; height:7px; border-radius:50%;
          background:var(--p-lt); animation:bo 1.2s ease-in-out infinite;
        }
        .dots span:nth-child(2){animation-delay:.15s;}
        .dots span:nth-child(3){animation-delay:.3s;}
        @keyframes bo { 0%,80%,100%{transform:translateY(0);opacity:.45;} 40%{transform:translateY(-6px);opacity:1;} }

        .cur {
          display:inline-block; width:2px; height:1em;
          background:var(--ac); margin-left:2px; vertical-align:text-bottom;
          animation:cb .8s ease-in-out infinite;
        }
        @keyframes cb { 0%,100%{opacity:1;} 50%{opacity:0;} }

        /* INPUT */
        .inp-a {
          position:relative; z-index:10; flex-shrink:0;
          background:linear-gradient(180deg,transparent 0%,var(--bg) 22%);
          border-top:1px solid var(--bdr);
          padding:.72rem 1rem .9rem;
        }
        .inp-w { max-width:800px; margin:0 auto; }
        .inp-r { display:flex; gap:.52rem; align-items:flex-end; }
        .inp-f { flex:1; position:relative; }

        textarea.ta {
          width:100%;
          background:var(--bg3); border:1.5px solid var(--bdr);
          border-radius:1rem; padding:.72rem 2.75rem .72rem .92rem;
          color:var(--txt); font-family:'Nunito',sans-serif;
          font-size:clamp(.79rem,2.4vw,.87rem);
          resize:none; min-height:47px; max-height:118px;
          outline:none; line-height:1.5;
          transition:border-color .2s,box-shadow .2s;
        }
        textarea.ta::placeholder { color:var(--muted); }
        textarea.ta:focus {
          border-color:var(--p-lt);
          box-shadow:0 0 0 3px rgba(168,50,50,0.17),0 3px 15px rgba(168,50,50,0.1);
        }

        .mic {
          position:absolute; right:.58rem; bottom:.58rem;
          width:27px; height:27px; border-radius:7px;
          background:none; border:none; cursor:pointer;
          display:flex; align-items:center; justify-content:center;
          color:var(--muted); transition:all .17s;
        }
        .mic:hover { color:var(--ac); }
        .mic.rec { background:#ef4444; color:#fff; animation:rp 1s ease-in-out infinite; }
        @keyframes rp {
          0%,100%{box-shadow:0 0 0 0 rgba(239,68,68,.4);}
          50%{box-shadow:0 0 0 7px rgba(239,68,68,0);}
        }
        .mic svg { width:14px; height:14px; }

        .send {
          width:47px; height:47px; border-radius:.92rem;
          background:var(--u-grad); border:none; color:#fff;
          display:flex; align-items:center; justify-content:center;
          cursor:pointer; flex-shrink:0; transition:all .17s;
          box-shadow:0 4px 15px var(--glow);
        }
        .send:hover:not(:disabled) {
          transform:translateY(-2px) scale(1.06);
          box-shadow:0 7px 23px var(--glow);
        }
        .send:disabled { opacity:.37; cursor:not-allowed; box-shadow:none; }
        .send svg { width:18px; height:18px; }

        .hint {
          text-align:center; font-size:.63rem;
          color:var(--muted); margin-top:.4rem; letter-spacing:.02em;
        }

        /* RESPONSIVE */
        @media(max-width:600px){
          .hdr { padding:.62rem .78rem; }
          .chat { padding:.72rem .62rem; }
          .inp-a { padding:.58rem .62rem .78rem; }
          .mw { max-width:80vw; }
          .ibtn { width:30px; height:30px; }
          .send { width:42px; height:42px; }
          .logo { width:37px; height:37px; }
        }
        @media(max-width:360px){
          .hdr-name { font-size:.85rem; }
          .chip { font-size:.71rem; padding:.36rem .68rem; }
        }
      `}</style>

      <div className="root">

        {/* HEADER */}
        <header className="hdr">
          <div className="hdr-l">
            <div className="logo">
              <div className="logo-c"><Bot /></div>
            </div>
            <div>
              <div className="hdr-name">DHRUV AI</div>
              <div className="hdr-st">
                <span className={`dot ${isConnected ? "" : "off"}`} />
                {isConnected ? "Connected • Ready" : "Disconnected"}
              </div>
            </div>
          </div>
          <div className="hdr-r">
            <button className="ibtn" onClick={clearConversation} title="Clear chat">
              <Trash2 size={14} />
            </button>
            <button className="ibtn" onClick={downloadConversation} title="Download">
              <Download size={14} />
            </button>
            <button className="ibtn" title="Settings">
              <Settings size={14} />
            </button>
          </div>
        </header>

        {/* CHAT AREA */}
        <div className="chat">
          <div className="ci">

            {/* Welcome */}
            {messages.length === 0 && !stream && (
              <div className="wel">
                <div className="worb">
                  <div className="worb-r" />
                  <div className="worb-c"><Bot /></div>
                </div>
                <div className="wtitle">Namaste, Main Dhruv AI Hoon!</div>
                <div className="wdesc">
                  Aapka intelligent AI assistant — kuch bhi poochho, main yahan hoon. ✨
                </div>
                <div className="chips">
                  {[
                    { l: "✨ Kya kar sakte ho?",  v: "Aap mujhe kya kya help kar sakte ho?" },
                    { l: "🌟 Fun fact batao",      v: "Mujhe ek interesting fun fact batao" },
                    { l: "🤖 AI explain karo",     v: "AI ko simple tarike se explain karo" },
                    { l: "💡 Creative idea do",    v: "Mujhe ek creative project idea do" },
                  ].map((s, i) => (
                    <button key={i} className="chip" onClick={() => setInput(s.v)}>
                      {s.l}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Messages */}
            {messages.map((m, i) => (
              <div key={m.id || i} className={`row ${m.role === "user" ? "u" : ""}`}>
                <div className={`av ${m.role === "user" ? "ua" : "ba"}`}>
                  {m.role === "user" ? <User /> : <Bot />}
                </div>
                <div className="mw">
                  <div className={`bub ${m.role === "user" ? "ub" : m.role === "system" ? "sb" : "bb"}`}>
                    {m.content}
                    {m.isTranscribed && <span className="mtag">🎤</span>}
                  </div>
                  <div className="meta">
                    <span className="ts">{formatTime(m.timestamp)}</span>
                    {m.role !== "system" && (
                      <button className="cp" onClick={() => copyToClipboard(m.content, m.id)}>
                        {copiedId === m.id ? <Check /> : <Copy />}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}

            {/* Typing dots */}
            {isTyping && !stream && (
              <div className="row">
                <div className="av ba"><Bot /></div>
                <div className="bub bb" style={{ padding: 0 }}>
                  <div className="dots"><span /><span /><span /></div>
                </div>
              </div>
            )}

            {/* Streaming */}
            {stream && (
              <div className="row">
                <div className="av ba"><Bot /></div>
                <div className="mw">
                  <div className="bub bb">
                    {stream}
                    <span className="cur" />
                  </div>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* INPUT */}
        <div className="inp-a">
          <div className="inp-w">
            <div className="inp-r">
              <div className="inp-f">
                <textarea
                  className="ta"
                  ref={inputRef}
                  rows="1"
                  placeholder="Kuch bhi poochho Dhruv AI se... ya mic use karo 🎤"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      sendMessage();
                    }
                  }}
                />
                <button
                  className={`mic ${isRecording ? "rec" : ""}`}
                  onClick={isRecording ? stopRecording : startRecording}
                  title={isRecording ? "Stop recording" : "Start voice input"}
                >
                  {isRecording ? <MicOff /> : <Mic />}
                </button>
              </div>
              <button className="send" onClick={sendMessage} disabled={!input.trim()}>
                <Send />
              </button>
            </div>
            <div className="hint">
              Enter = Send &nbsp;•&nbsp; Shift+Enter = New Line &nbsp;•&nbsp; 🎤 Voice input
            </div>
          </div>
        </div>

      </div>
    </>
  );
}