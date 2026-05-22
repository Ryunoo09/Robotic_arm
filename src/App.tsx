import { useState, useEffect, useRef } from "react";
import { 
  Wifi, 
  WifiOff, 
  Terminal, 
  Cpu, 
  Play, 
  Square, 
  Download, 
  RotateCcw, 
  Maximize, 
  Eye, 
  Info,
  Layers,
  ChevronUp,
  XCircle,
  TrendingUp,
  Workflow
} from "lucide-react";

interface LogMessage {
  id: string;
  time: string;
  type: "SENT" | "RECV" | "ERR" | "SYS";
  text: string;
}

export default function App() {
  // Connection states
  const [wsUrl, setWsUrl] = useState("ws://192.168.4.1/ws");
  const [connectionStatus, setConnectionStatus] = useState<"disconnected" | "connecting" | "connected" | "reconnecting">("disconnected");
  const [reconnectSeconds, setReconnectSeconds] = useState(3);
  const [sentCount, setSentCount] = useState(0);
  const [recvCount, setRecvCount] = useState(0);

  // Demo / Local Simulator Mode (Excellent UX for testing in AI Studio iframe!)
  const [isDemoMode, setIsDemoMode] = useState(true);

  // Arm control state
  const [angles, setAngles] = useState({ B: 90, E: 90, G: 90 });
  const [joystickDirection, setJoystickDirection] = useState<"center" | "up" | "down">("center");

  // Button hold references
  const [isL1Held, setIsL1Held] = useState(false);
  const [isR1Held, setIsR1Held] = useState(false);

  // Logs state
  const [logs, setLogs] = useState<LogMessage[]>([
    { id: "init", time: formatTime(), type: "SYS", text: "ARM Dashboard initialized. Ready to connect." },
    { id: "tip", time: formatTime(), type: "SYS", text: "🔥 Tip: Toggle 'Demo Mode' to simulate feedback right inside this preview page!" }
  ]);

  // Card changes references to trigger flash-active animations
  const [flashB, setFlashB] = useState(false);
  const [flashEA, setFlashEA] = useState(false);
  const [flashEB, setFlashEB] = useState(false);
  const [flashG, setFlashG] = useState(false);

  const prevB = useRef(90);
  const prevE = useRef(90);
  const prevG = useRef(90);

  // DOM Refs
  const nippleRef = useRef<HTMLDivElement>(null);
  const managerRef = useRef<any>(null);
  const logContainerRef = useRef<HTMLDivElement>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<any>(null);
  const joystickYRef = useRef(0);

  // Shared variables ref to avoid closure issues in intervals
  const stateRef = useRef({ angles, connectionStatus, isDemoMode, sentCount, recvCount });
  useEffect(() => {
    stateRef.current = { angles, connectionStatus, isDemoMode, sentCount, recvCount };
  }, [angles, connectionStatus, isDemoMode, sentCount, recvCount]);

  // Format MM:SS function
  function formatTime() {
    const now = new Date();
    const mm = String(now.getMinutes()).padStart(2, "0");
    const ss = String(now.getSeconds()).padStart(2, "0");
    return `${mm}:${ss}`;
  }

  // Clear logs
  const clearLogs = () => {
    setLogs([]);
  };

  // Add custom helper log
  const addLog = (type: "SENT" | "RECV" | "ERR" | "SYS", text: string) => {
    const newLog: LogMessage = {
      id: Math.random().toString(36).substring(2, 9),
      time: formatTime(),
      type,
      text,
    };
    setLogs((prev) => [...prev, newLog]);
  };

  // Handle flash animations on servo values change
  useEffect(() => {
    if (angles.B !== prevB.current) {
      setFlashB(true);
      const timer = setTimeout(() => setFlashB(false), 300);
      prevB.current = angles.B;
      return () => clearTimeout(timer);
    }
  }, [angles.B]);

  useEffect(() => {
    if (angles.E !== prevE.current) {
      setFlashEA(true);
      setFlashEB(true);
      const timer = setTimeout(() => {
        setFlashEA(false);
        setFlashEB(false);
      }, 300);
      prevE.current = angles.E;
      return () => clearTimeout(timer);
    }
  }, [angles.E]);

  useEffect(() => {
    if (angles.G !== prevG.current) {
      setFlashG(true);
      const timer = setTimeout(() => setFlashG(false), 300);
      prevG.current = angles.G;
      return () => clearTimeout(timer);
    }
  }, [angles.G]);

  // Keep logs scrolled down
  useEffect(() => {
    if (logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [logs]);

  // Stream actual values every 50ms (sendMove)
  useEffect(() => {
    let sendInterval: any = null;
    let lastSentAngles = { B: -1, E: -1, G: -1 };

    if (connectionStatus === "connected") {
      sendInterval = setInterval(() => {
        const currentAngles = stateRef.current.angles;
        const payload = { cmd: "move", B: currentAngles.B, E: currentAngles.E, G: currentAngles.G };
        
        // Send payload via websocket
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify(payload));
        }

        // Only add SENT log if values actually changed to prevent drowning the logs
        if (
          currentAngles.B !== lastSentAngles.B ||
          currentAngles.E !== lastSentAngles.E ||
          currentAngles.G !== lastSentAngles.G
        ) {
          addLog("SENT", `move → B:${currentAngles.B} E:${currentAngles.E} G:${currentAngles.G}`);
          lastSentAngles = { ...currentAngles };
        }
        
        setSentCount((prev) => prev + 1);
      }, 50);
    }

    return () => {
      if (sendInterval) clearInterval(sendInterval);
    };
  }, [connectionStatus]);

  // Demo mode mock feedback
  useEffect(() => {
    let feedbackInterval: any = null;
    if (connectionStatus === "connected" && isDemoMode) {
      // Simulate status packets from ESP32 every 200ms
      feedbackInterval = setInterval(() => {
        const currentAngles = stateRef.current.angles;
        // Mock feedback matching {"status":"ok","B":x,"E":y,"G":z}
        setRecvCount((prev) => prev + 1);
        addLog("RECV", `status → B:${currentAngles.B} E:${currentAngles.E} G:${currentAngles.G}`);
      }, 200);
    }
    return () => {
      if (feedbackInterval) clearInterval(feedbackInterval);
    };
  }, [connectionStatus, isDemoMode]);

  // Close connection helper
  const disconnectWS = () => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
    }
    if (wsRef.current) {
      wsRef.current.close();
    }
    setConnectionStatus("disconnected");
    addLog("SYS", "Disconnected manually.");
  };

  // Connect helper
  const connectWS = (targetUrl: string) => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
    }
    
    addLog("SYS", `Connecting to ${targetUrl}...`);
    setConnectionStatus("connecting");

    if (isDemoMode) {
      // Simulation behavior
      setTimeout(() => {
        setConnectionStatus("connected");
        addLog("SYS", "Connected! ✓ (Local Demo Simulator Mode)");
      }, 800);
      return;
    }

    try {
      const socket = new WebSocket(targetUrl);
      wsRef.current = socket;

      socket.onopen = () => {
        setConnectionStatus("connected");
        addLog("SYS", "Connected! ✓");
      };

      socket.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data && data.status === "ok") {
            setRecvCount((prev) => prev + 1);
            setAngles((prev) => ({
              B: typeof data.B === "number" ? data.B : prev.B,
              E: typeof data.E === "number" ? data.E : prev.E,
              G: typeof data.G === "number" ? data.G : prev.G,
            }));
            addLog("RECV", `status → B:${data.B} E:${data.E} G:${data.G}`);
          }
        } catch (err) {
          addLog("ERR", `JSON decode error: ${event.data}`);
        }
      };

      socket.onerror = () => {
        addLog("ERR", "WebSocket Connection lost/error!");
      };

      socket.onclose = () => {
        setConnectionStatus("reconnecting");
        addLog("SYS", "Disconnected. Attempting auto-reconnect...");
        runReconnectCountdown(targetUrl);
      };

    } catch (e: any) {
      addLog("ERR", `Setup Error: ${e.message}`);
      setConnectionStatus("reconnecting");
      runReconnectCountdown(targetUrl);
    }
  };

  // Reconnection countdown helper
  const runReconnectCountdown = (targetUrl: string) => {
    let sec = 3;
    setReconnectSeconds(sec);
    
    const tick = () => {
      sec--;
      setReconnectSeconds(sec);
      if (sec <= 0) {
        connectWS(targetUrl);
      } else {
        reconnectTimerRef.current = setTimeout(tick, 1000);
      }
    };
    reconnectTimerRef.current = setTimeout(tick, 1000);
  };

  // L1 BASE rotate left held loops
  useEffect(() => {
    let interval: any = null;
    if (isL1Held && connectionStatus === "connected") {
      interval = setInterval(() => {
        setAngles((prev) => ({
          ...prev,
          B: Math.max(0, prev.B - 2)
        }));
      }, 100);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isL1Held, connectionStatus]);

  // R1 BASE rotate right held loops
  useEffect(() => {
    let interval: any = null;
    if (isR1Held && connectionStatus === "connected") {
      interval = setInterval(() => {
        setAngles((prev) => ({
          ...prev,
          B: Math.min(180, prev.B + 2)
        }));
      }, 100);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isR1Held, connectionStatus]);

  // Functions for Action Presses
  const triggerL1Press = () => {
    if (connectionStatus !== "connected") return;
    setIsL1Held(true);
    setIsR1Held(false);
    
    const payload = { cmd: "btn", action: "L1_PRESS" };
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
    addLog("SENT", "BTN → L1_PRESS | BASE putar kiri ↺");
  };

  const triggerL1Release = () => {
    if (!isL1Held) return;
    setIsL1Held(false);
    
    const payload = { cmd: "btn", action: "L1_RELEASE" };
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
    addLog("SENT", "BTN → L1_RELEASE | BASE berhenti");
  };

  const triggerR1Press = () => {
    if (connectionStatus !== "connected") return;
    setIsR1Held(true);
    setIsL1Held(false);
    
    const payload = { cmd: "btn", action: "R1_PRESS" };
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
    addLog("SENT", "BTN → R1_PRESS | BASE putar kanan ↻");
  };

  const triggerR1Release = () => {
    if (!isR1Held) return;
    setIsR1Held(false);
    
    const payload = { cmd: "btn", action: "R1_RELEASE" };
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
    addLog("SENT", "BTN → R1_RELEASE | BASE berhenti");
  };

  const triggerGrip = () => {
    if (connectionStatus !== "connected") return;
    setAngles((prev) => ({ ...prev, G: 0 }));
    
    const payload = { cmd: "btn", action: "GRIP_PRESS" };
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
    addLog("SENT", "BTN → GRIP_PRESS | Gripper menutup 🤏");
  };

  const triggerRelease = () => {
    if (connectionStatus !== "connected") return;
    setAngles((prev) => ({ ...prev, G: 180 }));
    
    const payload = { cmd: "btn", action: "RELEASE_PRESS" };
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
    addLog("SENT", "BTN → RELEASE_PRESS | Gripper membuka ✋");
  };

  // Keyboard controls effect
  useEffect(() => {
    const activeKeys = new Set<string>();

    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if inside fields
      if (document.activeElement?.tagName === "INPUT" || document.activeElement?.tagName === "TEXTAREA") {
        return;
      }

      const key = e.key.toUpperCase();
      if (activeKeys.has(key)) return; // Prevent repetitious events
      activeKeys.add(key);

      if (key === "A") {
        triggerL1Press();
      } else if (key === "D") {
        triggerR1Press();
      } else if (key === "G") {
        triggerGrip();
      } else if (key === "R") {
        triggerRelease();
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const key = e.key.toUpperCase();
      activeKeys.delete(key);

      if (key === "A") {
        triggerL1Release();
      } else if (key === "D") {
        triggerR1Release();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [connectionStatus]);

  // Interval for smooth incremental angle modifications based on active joystick Y vector deflection
  useEffect(() => {
    let joystickInterval: any = null;
    
    if (connectionStatus === "connected") {
      joystickInterval = setInterval(() => {
        const y = joystickYRef.current;
        // Apply deadzone of 0.05
        if (Math.abs(y) > 0.05) {
          setAngles((prev) => {
            // Smoothly modify the angle incrementally (e.g., max 3 degrees per 50ms block)
            const step = y * 3.0;
            let calculatedE = Math.round(prev.E + step);
            calculatedE = Math.max(0, Math.min(180, calculatedE));

            if (prev.E === calculatedE) return prev;

            // Send websocket package command
            const axisPayload = { cmd: "btn", action: "JOY_MOVE", axis: "E", value: calculatedE };
            if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
              wsRef.current.send(JSON.stringify(axisPayload));
            }

            const directionName = y > 0 ? "↑ NAIK" : "↓ TURUN";
            addLog("SENT", `JOY → ELBOW: ${calculatedE}° (${directionName})`);

            return { ...prev, E: calculatedE };
          });
        }
      }, 50);
    }

    return () => {
      if (joystickInterval) {
        clearInterval(joystickInterval);
      }
    };
  }, [connectionStatus]);

  // NippleJS Joystick Setup
  useEffect(() => {
    let activeManager: any = null;

    const initJoystick = () => {
      if (nippleRef.current && (window as any).nipplejs) {
        try {
          // Clear container first
          nippleRef.current.innerHTML = "";
          
          const manager = (window as any).nipplejs.create({
            zone: nippleRef.current,
            mode: "static",
            position: { left: "50%", top: "50%" },
            color: "#00d4ff",
            lockY: true,
          });

          activeManager = manager;

          manager.on("move", (evt: any, data: any) => {
            if (!data || !data.vector) return;
            const y = data.vector.y; // -1 to +1

            // Set real-time ref value to be incremented smoothly in the interval loop
            joystickYRef.current = y;

            if (y > 0.15) {
              setJoystickDirection("up");
            } else if (y < -0.15) {
              setJoystickDirection("down");
            } else {
              setJoystickDirection("center");
            }
          });

          manager.on("end", () => {
            joystickYRef.current = 0;
            setJoystickDirection("center");
            
            setAngles((prev) => {
              const centeringPayload = { cmd: "btn", action: "JOY_CENTER" };
              if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
                wsRef.current.send(JSON.stringify(centeringPayload));
              }
              addLog("SENT", `JOY → CENTER, ELBOW hold: ${prev.E}°`);
              return prev;
            });
          });

        } catch (err) {
          console.error("NippleJS load error: ", err);
        }
      }
    };

    // Initialize with fallback delay to let the window.nipplejs settle
    const timer = setTimeout(initJoystick, 150);

    return () => {
      clearTimeout(timer);
      joystickYRef.current = 0; // stop any stray motion
      if (activeManager) {
        activeManager.destroy();
      }
    };
  }, [connectionStatus]);

  // Dynamic status indicators and states
  const getBIndicatorLabel = (val: number) => {
    if (val < 85) return "← KIRI";
    if (val > 95) return "KANAN →";
    return "CENTER";
  };

  const getEIndicatorLabel = (val: number) => {
    if (val < 85) return "↓ TURUN";
    if (val > 95) return "↑ NAIK";
    return "CENTER";
  };

  const getGIndicatorLabel = (val: number) => {
    if (val <= 10) return "MENUTUP 🤏";
    if (val >= 170) return "TERBUKA ✋";
    return "SEBAGIAN";
  };

  // Get color depending on servo ranges: 0-60 (#ff3300/merah), 61-120 (#0088ff/biru), 121-180 (#00ff88/hijau)
  const getAngleColor = (angle: number) => {
    if (angle <= 60) return "#ff3300"; // orange-red
    if (angle <= 120) return "#0088ff"; // cyan-blue
    return "#00ff88"; // neon green
  };

  // Prepare string payload for the standalone single file HTML download
  const handleDownloadStandalone = () => {
    const rawHTML = `<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>🦾 ARM ROBOT CONTROLLER</title>
    <!-- Google Fonts -->
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Orbitron:wght@400;700;900&family=Rajdhani:wght@300;400;600&display=swap" rel="stylesheet">
    <!-- Tailwind CSS CDN -->
    <script src="https://cdn.tailwindcss.com"></script>
    <script src="https://cdnjs.cloudflare.com/ajax/libs/nipplejs/0.10.1/nipplejs.min.js"></script>
    <style>
        body {
            background-color: #0a0a0f;
            color: #ffffff;
            font-family: 'Rajdhani', sans-serif;
            overflow-x: hidden;
        }
        .font-orbitron {
            font-family: 'Orbitron', sans-serif;
        }
        /* Neon glows */
        .shadow-neon-blue {
            box-shadow: 0 0 15px rgba(0, 212, 255, 0.4), inset 0 0 10px rgba(0, 212, 255, 0.1);
        }
        .shadow-neon-green {
            box-shadow: 0 0 15px rgba(0, 255, 136, 0.4), inset 0 0 10px rgba(0, 255, 136, 0.1);
        }
        .shadow-neon-orange {
            box-shadow: 0 0 15px rgba(255, 136, 0, 0.4), inset 0 0 10px rgba(255, 136, 0, 0.1);
        }
        .shadow-neon-red {
            box-shadow: 0 0 15px rgba(255, 51, 0, 0.4), inset 0 0 10px rgba(255, 51, 0, 0.1);
        }
        .text-glow-blue {
            text-shadow: 0 0 8px rgba(0, 212, 255, 0.6);
        }
        .text-glow-green {
            text-shadow: 0 0 8px rgba(0, 255, 136, 0.6);
        }
        
        .nipple-container {
            position: relative;
            width: 200px;
            height: 200px;
            border: 1px solid rgba(0, 212, 255, 0.3);
            border-radius: 50%;
            box-shadow: 0 0 15px rgba(0, 212, 255, 0.2), inset 0 0 12px rgba(0, 212, 255, 0.1);
            background: rgba(10, 10, 15, 0.6);
            backdrop-filter: blur(4px);
        }

        .nipple .back {
            background: rgba(0, 212, 255, 0.08) !important;
            border: 2px solid #00d4ff !important;
            box-shadow: 0 0 15px rgba(0, 212, 255, 0.5), inset 0 0 10px rgba(0, 212, 255, 0.2) !important;
            width: 100px !important;
            height: 100px !important;
            margin-left: -50px !important;
            margin-top: -50px !important;
        }

        .nipple .front {
            background: #00d4ff !important;
            box-shadow: 0 0 15px rgba(0, 212, 255, 0.9) !important;
            width: 44px !important;
            height: 44px !important;
            margin-left: -22px !important;
            margin-top: -22px !important;
        }

        @keyframes pulse-neon {
            0%, 100% { opacity: 1; box-shadow: 0 0 15px rgba(0, 255, 136, 0.6), inset 0 0 5px rgba(0, 255, 136, 0.2); }
            50% { opacity: 0.6; box-shadow: 0 0 5px rgba(0, 255, 136, 0.2), inset 0 0 1px rgba(0, 255, 136, 0.1); }
        }
        .animate-pulse-green { animation: pulse-neon 2s infinite ease-in-out; }

        @keyframes pulse-yellow {
            0%, 100% { opacity: 1; box-shadow: 0 0 15px rgba(250, 204, 21, 0.6), inset 0 0 5px rgba(250, 204, 21, 0.2); }
            50% { opacity: 0.6; box-shadow: 0 0 5px rgba(250, 204, 21, 0.2), inset 0 0 1px rgba(250, 204, 21, 0.1); }
        }
        .animate-pulse-yellow { animation: pulse-yellow 2s infinite ease-in-out; }

        @keyframes pulse-red {
            0%, 100% { opacity: 1; box-shadow: 0 0 15px rgba(255, 51, 0, 0.6), inset 0 0 5px rgba(255, 51, 0, 0.2); }
            50% { opacity: 0.6; box-shadow: 0 0 5px rgba(255, 51, 0, 0.2), inset 0 0 1px rgba(255, 51, 0, 0.1); }
        }
        .animate-pulse-red { animation: pulse-red 2s infinite ease-in-out; }

        @keyframes flash-glow {
            0% { box-shadow: 0 0 25px rgba(0, 212, 255, 0.8); border-color: rgba(0, 212, 255, 0.8); }
            100% { box-shadow: none; border-color: rgba(0, 212, 255, 0.15); }
        }
        .flash-active { animation: flash-glow 0.3s ease-out; }
        
        .disabled-element {
            opacity: 0.4 !important;
            pointer-events: none !important;
            filter: grayscale(80%) !important;
        }
    </style>
</head>
<body class="p-4 md:p-8 flex flex-col min-h-screen">

    <!-- CONTAINER UTAMA -->
    <div class="max-w-7xl mx-auto w-full flex-grow flex flex-col gap-6">

        <!-- SECTION 1: HEADER & WEBSOCKET PANEL -->
        <header class="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start w-full bg-slate-900/30 border border-cyan-500/10 backdrop-blur-md rounded-2xl p-6 shadow-neon-blue">
            
            <!-- Judul -->
            <div class="flex flex-col justify-center">
                <h1 class="font-orbitron font-black text-2xl md:text-3xl tracking-wider text-[#00d4ff] text-glow-blue flex items-center gap-2">
                    🦾 ARM ROBOT
                </h1>
                <p class="font-orbitron text-xs tracking-widest text-[#0088ff] font-bold mt-1 uppercase">
                    SYS-CONTROLLER v1.0
                </p>
            </div>

            <!-- WebSocket Setup Card -->
            <div class="flex flex-col gap-4 bg-black/40 border border-slate-800 p-4 rounded-xl">
                <div class="flex items-center justify-between">
                    <span class="font-orbitron text-xs font-bold tracking-wider text-gray-400">WS GATEWAY</span>
                    <div id="status-indicator" class="flex items-center gap-2">
                        <div id="status-light" class="w-3.5 h-3.5 rounded-full animate-pulse-red"></div>
                        <span id="status-text" class="font-orbitron text-xs font-black tracking-widest text-red-500">DISCONNECTED</span>
                    </div>
                </div>
                
                <div class="flex gap-2">
                    <input id="ws-url-input" type="text" value="ws://192.168.4.1/ws" placeholder="ws://192.168.1.x/ws" 
                           class="bg-slate-950/80 border border-slate-800 text-[#00d4ff] font-mono text-sm px-3 py-2 rounded-lg focus:outline-none focus:border-[#00d4ff] flex-grow shadow-inner">
                    <button id="btn-connect" class="bg-[#00ff88]/10 border border-[#00ff88]/30 hover:bg-[#00ff88] hover:text-black hover:shadow-neon-green transition-all duration-300 font-orbitron font-bold text-xs tracking-wider text-[#00ff88] px-4 py-2 rounded-lg cursor-pointer">
                        CONNECT
                    </button>
                    <button id="btn-disconnect" class="hidden bg-red-950/20 border border-red-500/30 hover:bg-red-600 hover:text-white transition-all duration-300 font-orbitron font-bold text-xs tracking-wider text-red-500 px-4 py-2 rounded-lg cursor-pointer">
                        DISCONNECT
                    </button>
                </div>
            </div>

            <!-- Log Box -->
            <div class="flex flex-col bg-black/60 border border-slate-800 rounded-xl overflow-hidden text-xs relative h-[140px]">
                <div class="flex justify-between items-center bg-[#0d0d16] border-b border-slate-800/60 px-3 py-1.5 font-mono text-gray-400">
                    <span class="flex items-center gap-1.5 text-cyan-400 font-semibold tracking-wide">
                        ⚡ WS TERMINAL LOG
                    </span>
                    <div class="flex items-center gap-4 text-[10px]">
                        <span id="traffic-counters">↑ Sent: 0 &nbsp;&nbsp; ↓ Recv: 0</span>
                        <button id="btn-clear-logs" class="bg-slate-800/50 hover:bg-slate-700/80 text-gray-300 px-2 py-0.5 rounded text-[10px] uppercase font-bold cursor-pointer transition">
                            CLEAR
                        </button>
                    </div>
                </div>
                <div id="log-content" class="flex-grow p-3 space-y-1 font-mono overflow-y-auto leading-relaxed">
                    <!-- Logs injection -->
                </div>
            </div>
        </header>

        <!-- SECTION 2: AREA KONTROL UTAMA -->
        <main id="control-area" class="disabled-element grid grid-cols-1 md:grid-cols-2 gap-8 w-full bg-slate-900/10 border border-slate-800/50 backdrop-blur-sm p-6 rounded-2xl shadow-inner flex-grow items-center">
            
            <!-- KOLOM KIRI: JOYSTICK ELBOW -->
            <div class="flex flex-col items-center py-4">
                <div class="text-glow-blue font-orbitron text-cyan-400 font-bold tracking-wider text-center text-lg">
                    ARM ELEVATION
                </div>
                <div class="text-gray-400 font-rajdhani text-sm tracking-wide uppercase mb-6 text-center">
                    ELBOW CONTROL (Y-AXIS ONLY)
                </div>
                
                <!-- Joystick container -->
                <div id="joystick-zone" class="nipple-container flex items-center justify-center"></div>
                
                <div class="mt-6 flex flex-col items-center text-center">
                    <div class="font-orbitron font-bold text-lg text-cyan-300">
                        ELBOW: <span id="elbow-angle-display" class="text-[#00d4ff]">90°</span>
                    </div>
                    
                    <!-- Direction arrows -->
                    <div class="mt-3 flex items-center gap-4 bg-[#0d0d14] border border-cyan-800/30 px-5 py-2.5 rounded-full">
                        <span id="arrow-up" class="text-xl transition-all duration-300 text-gray-700">▲</span>
                        <span id="arrow-center" class="text-xl transition-all duration-300 text-white font-black">●</span>
                        <span id="arrow-down" class="text-xl transition-all duration-300 text-gray-700">▼</span>
                    </div>
                </div>
            </div>

            <!-- KOLOM KANAN: ACTION GRID 2X2 -->
            <div class="flex flex-col justify-center gap-4">
                <h3 class="font-orbitron text-xs tracking-widest text-[#0088ff] font-bold uppercase border-b border-slate-800/80 pb-2 mb-2 text-center md:text-left">
                    ACTUATOR CONTROLS
                </h3>
                
                <div class="grid grid-cols-2 gap-4">
                    <!-- L1 Button -->
                    <button id="btn-l1" class="group flex flex-col items-center justify-center bg-[#0a1628] border border-[#0088ff]/30 active:scale-[0.93] active:bg-[#0088ff] active:text-white transition-all duration-150 p-5 rounded-xl border-dashed relative shadow-sm cursor-pointer select-none">
                        <span class="font-orbitron font-black text-xl text-[#0088ff] tracking-widest group-active:text-white group-active:text-glow-blue">L1</span>
                        <span class="font-orbitron text-[10px] tracking-wide text-gray-300 mt-1">↺ ROTATE LEFT</span>
                        <span class="text-[9px] text-[#0088ff] font-mono mt-1 mt-auto bg-blue-900/10 px-2 py-0.5 rounded">[A]</span>
                    </button>

                    <!-- R1 Button -->
                    <button id="btn-r1" class="group flex flex-col items-center justify-center bg-[#0a1628] border border-[#0088ff]/30 active:scale-[0.93] active:bg-[#0088ff] active:text-white transition-all duration-150 p-5 rounded-xl border-[#0088ff]/30 shadow-sm cursor-pointer select-none">
                        <span class="font-orbitron font-black text-xl text-[#0088ff] tracking-widest group-active:text-white group-active:text-glow-blue">R1</span>
                        <span class="font-orbitron text-[10px] tracking-wide text-gray-300 mt-1">ROTATE RIGHT ↻</span>
                        <span class="text-[9px] text-[#0088ff] font-mono mt-1 mt-auto bg-blue-900/10 px-2 py-0.5 rounded">[D]</span>
                    </button>

                    <!-- GRIP Button -->
                    <button id="btn-grip" class="group flex flex-col items-center justify-center bg-[#1a0a00] border border-[#ff8800]/45 active:scale-[0.93] active:bg-[#ff8800] active:text-black transition-all duration-150 p-5 rounded-xl shadow-sm cursor-pointer select-none">
                        <span class="font-orbitron font-bold text-xl text-[#ff8800] tracking-wider group-active:text-black">🤏 GRIP</span>
                        <span class="font-orbitron text-[10px] tracking-wide text-gray-300 mt-1">CAPIT</span>
                        <span class="text-[9px] text-[#ff8800] font-mono mt-1 mt-auto bg-[#ff8800]/10 px-2 py-0.5 rounded">[G]</span>
                    </button>

                    <!-- RELEASE Button -->
                    <button id="btn-release" class="group flex flex-col items-center justify-center bg-[#1a0000] border border-[#ff3300]/45 active:scale-[0.93] active:bg-[#ff3300] active:text-white transition-all duration-150 p-5 rounded-xl shadow-sm cursor-pointer select-none">
                        <span class="font-orbitron font-bold text-xl text-[#ff3300] tracking-wider group-active:text-white">✋ RELEASE</span>
                        <span class="font-orbitron text-[10px] tracking-wide text-gray-300 mt-1">LEPAS</span>
                        <span class="text-[9px] text-[#ff3300] font-mono mt-1 mt-auto bg-[#ff3300]/10 px-2 py-0.5 rounded">[R]</span>
                    </button>
                </div>
            </div>
        </main>

        <!-- SECTION 3: STATUS PANEL SERVO -->
        <footer class="grid grid-cols-2 lg:grid-cols-4 gap-4 w-full">
            
            <!-- Cards: BASE -->
            <div id="card-base" class="bg-slate-900/40 border border-slate-800/80 p-4 rounded-xl flex flex-col gap-2 transition duration-300 relative overflow-hidden">
                <div class="absolute top-0 right-0 py-1 px-2.5 bg-slate-950 font-mono text-[9px] text-gray-500 rounded-bl border-l border-b border-slate-800">GPIO 13</div>
                <span class="font-orbitron font-bold text-xs tracking-wider text-gray-400">BASE SERVO</span>
                <div class="flex items-baseline justify-between mt-1">
                    <span id="angle-base" class="font-orbitron font-black text-2xl text-blue-400">90°</span>
                    <span id="label-base" class="font-orbitron font-bold text-[10px] text-gray-400">CENTER</span>
                </div>
                <div class="w-full bg-[#111119] h-2 rounded-full overflow-hidden mt-1 pb-0">
                    <div id="bar-base" class="h-full rounded-full transition-all duration-150" style="width: 50%; background-color: #0088ff;"></div>
                </div>
                <span class="text-[10px] uppercase font-mono tracking-widest text-[#0088ff] font-bold mt-1">[ROTATE]</span>
            </div>

            <!-- Cards: ELBOW A -->
            <div id="card-elbow-a" class="bg-slate-900/40 border border-slate-800/80 p-4 rounded-xl flex flex-col gap-2 transition duration-300 relative overflow-hidden">
                <div class="absolute top-0 right-0 py-1 px-2.5 bg-slate-950 font-mono text-[9px] text-gray-500 rounded-bl border-l border-b border-slate-800">GPIO 14</div>
                <span class="font-orbitron font-bold text-xs tracking-wider text-gray-400">ELBOW L (A)</span>
                <div class="flex items-baseline justify-between mt-1">
                    <span id="angle-elbow-a" class="font-orbitron font-black text-2xl text-cyan-400">90°</span>
                    <span id="label-elbow-a" class="font-orbitron font-bold text-[10px] text-gray-400">CENTER</span>
                </div>
                <div class="w-full bg-[#111119] h-2 rounded-full overflow-hidden mt-1 pb-0">
                    <div id="bar-elbow-a" class="h-full rounded-full transition-all duration-150" style="width: 50%; background-color: #0088ff;"></div>
                </div>
                <span id="label-action-elbow-a" class="text-[10px] uppercase font-mono tracking-widest text-[#00d4ff] font-bold mt-1">[CENTER]</span>
            </div>

            <!-- Cards: ELBOW B (MIRROR) -->
            <div id="card-elbow-b" class="bg-slate-900/40 border border-slate-800/80 p-4 rounded-xl flex flex-col gap-2 transition duration-300 relative overflow-hidden">
                <div class="absolute top-0 right-0 py-1 px-2.5 bg-slate-950 font-mono text-[9px] text-gray-500 rounded-bl border-l border-b border-slate-800">GPIO 27</div>
                <span class="font-orbitron font-bold text-xs tracking-wider text-gray-400">ELBOW R (B)</span>
                <div class="flex items-baseline justify-between mt-1">
                    <span id="angle-elbow-b" class="font-orbitron font-black text-2xl text-purple-400">90°</span>
                    <span class="font-orbitron font-bold text-[10px] text-gray-400">MIRROR</span>
                </div>
                <div class="w-full bg-[#111119] h-2 rounded-full overflow-hidden mt-1 pb-0">
                    <div id="bar-elbow-b" class="h-full rounded-full transition-all duration-150" style="width: 50%; background-color: #0088ff;"></div>
                </div>
                <span class="text-[10px] uppercase font-mono tracking-widest text-purple-400 font-bold mt-1">[MIRROR]</span>
            </div>

            <!-- Cards: GRIPPER -->
            <div id="card-gripper" class="bg-slate-900/40 border border-slate-800/80 p-4 rounded-xl flex flex-col gap-2 transition duration-300 relative overflow-hidden">
                <div class="absolute top-0 right-0 py-1 px-2.5 bg-slate-950 font-mono text-[9px] text-gray-500 rounded-bl border-l border-b border-slate-800">GPIO 26</div>
                <span class="font-orbitron font-bold text-xs tracking-wider text-gray-400">GRIPPER</span>
                <div class="flex items-baseline justify-between mt-1">
                    <span id="angle-gripper" class="font-orbitron font-black text-2xl text-[#ff8800]">90°</span>
                    <span id="label-gripper" class="font-orbitron font-bold text-[10px] text-gray-400">SEBAGIAN</span>
                </div>
                <div class="w-full bg-[#111119] h-2 rounded-full overflow-hidden mt-1 pb-0">
                    <div id="bar-gripper" class="h-full rounded-full transition-all duration-150" style="width: 50%; background-color: #0088ff;"></div>
                </div>
                <span id="label-action-gripper" class="text-[10px] uppercase font-mono tracking-widest text-[#ff8800] font-bold mt-1">[CAPIT]</span>
            </div>

        </footer>

    </div>

    <!-- LOGIKA JAVASCRIPT STANDALONE -->
    <script>
        // State management
        let ws = null;
        let isConnected = false;
        let angles = { B: 90, E: 90, G: 90 };
        let isL1Held = false;
        let isR1Held = false;
        let l1Interval = null;
        let r1Interval = null;
        let sendInterval = null;
        let sentCount = 0;
        let recvCount = 0;
        let reconnectTimer = null;

        // Element selection helper
        const $ = id => document.getElementById(id);

        function formatTime() {
            const now = new Date();
            const mm = String(now.getMinutes()).padStart(2, '0');
            const ss = String(now.getSeconds()).padStart(2, '0');
            return \`\${mm}:\${ss}\`;
        }

        function addLog(type, message) {
            const container = $('log-content');
            if (!container) return;

            let color = '#ffcc00'; // Default SYSTEM (Yellow)
            if (type === 'SENT') color = '#00d4ff'; // Blue
            if (type === 'RECV') color = '#00ff88'; // Green
            if (type === 'ERR')  color = '#ff3300'; // Red

            const prefix = \`[\${formatTime()}] [\${type}]\`;
            const div = document.createElement('div');
            div.style.color = color;
            div.className = 'font-mono text-xs whitespace-pre-wrap leading-relaxed animate-fade-in transition-all';
            div.innerHTML = \`<span class="text-slate-500 font-bold">\${prefix}</span> \${message}\`;

            container.appendChild(div);
            container.scrollTop = container.scrollHeight;
        }

        function updateCounters() {
            $('traffic-counters').innerText = \`↑ Sent: \${sentCount}   ↓ Recv: \${recvCount}\`;
        }

        // Initialize UI values
        function updateCards() {
            // Check changes to add flash effects
            const checkFlash = (elId, oldVal, newVal) => {
                if(oldVal !== newVal) {
                    const el = $(elId);
                    el.classList.add('flash-active');
                    setTimeout(() => el.classList.remove('flash-active'), 300);
                }
            };

            const prevB = parseInt($('angle-base').innerText);
            const prevEA = parseInt($('angle-elbow-a').innerText);
            const prevG = parseInt($('angle-gripper').innerText);

            checkFlash('card-base', prevB, angles.B);
            checkFlash('card-elbow-a', prevEA, angles.E);
            checkFlash('card-elbow-b', prevEA, angles.E); // mirror triggers along
            checkFlash('card-gripper', prevG, angles.G);

            // Update angle text displays
            $('angle-base').innerText = angles.B + '°';
            $('angle-elbow-a').innerText = angles.E + '°';
            $('angle-elbow-b').innerText = (180 - angles.E) + '°';
            $('angle-gripper').innerText = angles.G + '°';

            // Progress bar values and custom threshold colors
            const getProgressColor = (angle) => {
                if (angle <= 60) return '#ff3300';
                if (angle <= 120) return '#0088ff';
                return '#00ff88';
            };

            // BASE bar
            $('bar-base').style.width = \`\${(angles.B / 180) * 100}%\`;
            $('bar-base').style.backgroundColor = getProgressColor(angles.B);
            
            // ELBOW A bar
            $('bar-elbow-a').style.width = \`\${(angles.E / 180) * 100}%\`;
            $('bar-elbow-a').style.backgroundColor = getProgressColor(angles.E);

            // ELBOW B bar (Mirror)
            const bVal = 180 - angles.E;
            $('bar-elbow-b').style.width = \`\${(bVal / 180) * 100}%\`;
            $('bar-elbow-b').style.backgroundColor = getProgressColor(bVal);

            // Gripper bar
            $('bar-gripper').style.width = \`\${(angles.G / 180) * 100}%\`;
            $('bar-gripper').style.backgroundColor = getProgressColor(angles.G);

            // Status labels update
            // BASE
            let baseLabel = "CENTER";
            if(angles.B < 85) baseLabel = "← KIRI";
            else if(angles.B > 95) baseLabel = "KANAN →";
            $('label-base').innerText = baseLabel;

            // ELBOW A
            let elbowAction = "CENTER";
            if(angles.E < 85) elbowAction = "↓ TURUN";
            else if(angles.E > 95) elbowAction = "↑ NAIK";
            $('label-elbow-a').innerText = elbowAction;
            $('label-action-elbow-a').innerText = elbowAction === "CENTER" ? "[CENTER]" : \`[\${elbowAction.substring(2)}]\`;

            // GRIPPER label
            let gripLabel = "SEBAGIAN";
            if(angles.G <= 10) gripLabel = "MENUTUP";
            else if(angles.G >= 170) gripLabel = "TERBUKA";
            $('label-gripper').innerText = gripLabel;
            $('label-action-gripper').innerText = gripLabel === "MENUTUP" ? "[CAPIT]" : "[LEPAS]";

            // GRIP Grip level active glowing
            if(angles.G === 0) {
                $('btn-grip').classList.add('bg-[#ff8800]', 'text-black', 'shadow-neon-orange');
                $('btn-grip').classList.remove('bg-[#1a0a00]');
            } else {
                $('btn-grip').classList.remove('bg-[#ff8800]', 'text-black', 'shadow-neon-orange');
                $('btn-grip').classList.add('bg-[#1a0a00]');
            }

            // RELEASE Button active glowing as well if 180
            if(angles.G === 180) {
                $('btn-release').classList.add('bg-[#ff3300]', 'text-white', 'shadow-neon-red');
                $('btn-release').classList.remove('bg-[#1a0000]');
            } else {
                $('btn-release').classList.remove('bg-[#ff3300]', 'text-white', 'shadow-neon-red');
                $('btn-release').classList.add('bg-[#1a0000]');
            }
        }

        // Websocket connection management
        function connectWS() {
            if(reconnectTimer) clearTimeout(reconnectTimer);

            const urlInput = $('ws-url-input').value;
            addLog('SYS', \`Connecting to \${urlInput}...\`);

            // Upgrade state visual display to Connecting (yellow)
            $('status-light').className = 'w-3.5 h-3.5 rounded-full animate-pulse-yellow bg-yellow-500';
            $('status-text').className = 'font-orbitron text-xs font-black tracking-widest text-yellow-500';
            $('status-text').innerText = 'CONNECTING...';

            try {
                ws = new WebSocket(urlInput);

                ws.onopen = function() {
                    isConnected = true;
                    addLog('SYS', 'Connected! ✓');

                    // Upgrade status visual to Connected (green)
                    $('status-light').className = 'w-3.5 h-3.5 rounded-full bg-green-500 shadow-neon-green animate-pulse-green';
                    $('status-text').className = 'font-orbitron text-xs font-black tracking-widest text-[#00ff88] text-glow-green';
                    $('status-text').innerText = \`CONNECTED to \${urlInput}\`;

                    // Enable layout
                    $('control-area').classList.remove('disabled-element');
                    $('btn-connect').classList.add('hidden');
                    $('btn-disconnect').classList.remove('hidden');

                    // Start streaming move packages every 50ms
                    let lastSent = {B: -1, E: -1, G:-1};
                    sendInterval = setInterval(() => {
                        if (ws && ws.readyState === WebSocket.OPEN) {
                            const payload = { cmd: "move", B: angles.B, E: angles.E, G: angles.G };
                            ws.send(JSON.stringify(payload));
                            
                            // Log on change only
                            if (angles.B !== lastSent.B || angles.E !== lastSent.E || angles.G !== lastSent.G) {
                                addLog('SENT', \`move → B:\${angles.B} E:\${angles.E} G:\${angles.G}\`);
                                lastSent = { ...angles };
                            }
                            sentCount++;
                            updateCounters();
                        }
                    }, 50);
                };

                ws.onmessage = function(evt) {
                    try {
                        const data = JSON.parse(evt.data);
                        if (data && data.status === "ok") {
                            recvCount++;
                            updateCounters();
                            addLog('RECV', \`status → B:\${data.B} E:\${data.E} G:\${data.G}\`);
                            
                            angles.B = typeof data.B === "number" ? data.B : angles.B;
                            angles.E = typeof data.E === "number" ? data.E : angles.E;
                            angles.G = typeof data.G === "number" ? data.G : angles.G;
                            updateCards();
                        }
                    } catch(err) {
                        addLog('ERR', \`JSON error parsing feedback: \${evt.data}\`);
                    }
                };

                ws.onerror = function() {
                    addLog('ERR', 'WebSocket lost or connecting error occurred!');
                };

                ws.onclose = function() {
                    isConnected = false;
                    addLog('SYS', 'Disconnected from gateway.');

                    // Clear intervals
                    if (sendInterval) clearInterval(sendInterval);
                    if (l1Interval) clearInterval(l1Interval);
                    if (r1Interval) clearInterval(r1Interval);
                    isL1Held = false;
                    isR1Held = false;

                    // Disable elements visually
                    $('control-area').classList.add('disabled-element');
                    $('btn-disconnect').classList.add('hidden');
                    $('btn-connect').classList.remove('hidden');

                    // Visual trigger connection loss
                    $('status-light').className = 'w-3.5 h-3.5 rounded-full bg-red-500 shadow-neon-red animate-pulse-red';
                    
                    // Display auto-reconnect countdown of 3 seconds
                    let localCount = 3;
                    const countdown = () => {
                        if (isConnected) return;
                        $('status-text').className = 'font-orbitron text-xs font-black tracking-widest text-red-500';
                        $('status-text').innerText = \`RECONNECTING... \${localCount}s\`;
                        localCount--;
                        if (localCount < 0) {
                            connectWS();
                        } else {
                            reconnectTimer = setTimeout(countdown, 1000);
                        }
                    };
                    countdown();
                };

            } catch(e) {
                addLog('ERR', 'WebSocket initialization failed!');
            }
        }

        function disconnectWS() {
            if (reconnectTimer) clearTimeout(reconnectTimer);
            if(ws) ws.close();
            isConnected = false;
            addLog('SYS', 'Disconnected manually.');
        }

        // Action trigger send helper
        function sendPayload(payload, logMessage) {
            if(!isConnected) return;
            if (ws && ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify(payload));
            }
            if(logMessage) addLog('SENT', logMessage);
        }

        // Action methods
        function pressL1() {
            if(!isConnected || isL1Held) return;
            isL1Held = true;
            isR1Held = false;
            sendPayload({ cmd: "btn", action: "L1_PRESS" }, "BTN → L1_PRESS | BASE putar kiri ↺");
            
            l1Interval = setInterval(() => {
                angles.B = Math.max(0, angles.B - 2);
                updateCards();
            }, 100);
        }

        function releaseL1() {
            if(!isL1Held) return;
            isL1Held = false;
            if(l1Interval) clearInterval(l1Interval);
            sendPayload({ cmd: "btn", action: "L1_RELEASE" }, "BTN → L1_RELEASE | BASE berhenti");
        }

        function pressR1() {
            if(!isConnected || isR1Held) return;
            isR1Held = true;
            isL1Held = false;
            sendPayload({ cmd: "btn", action: "R1_PRESS" }, "BTN → R1_PRESS | BASE putar kanan ↻");
            
            r1Interval = setInterval(() => {
                angles.B = Math.min(180, angles.B + 2);
                updateCards();
            }, 100);
        }

        function releaseR1() {
            if(!isR1Held) return;
            isR1Held = false;
            if(r1Interval) clearInterval(r1Interval);
            sendPayload({ cmd: "btn", action: "R1_RELEASE" }, "BTN → R1_RELEASE | BASE berhenti");
        }

        function triggerGrip() {
            if(!isConnected) return;
            angles.G = 0;
            updateCards();
            sendPayload({ cmd: "btn", action: "GRIP_PRESS" }, "BTN → GRIP_PRESS | Gripper menutup 🤏");
        }

        function triggerRelease() {
            if(!isConnected) return;
            angles.G = 180;
            updateCards();
            sendPayload({ cmd: "btn", action: "RELEASE_PRESS" }, "BTN → RELEASE_PRESS | Gripper membuka ✋");
        }

        // Mouse + Touch interactions
        // Connection buttons
        $('btn-connect').onclick = connectWS;
        $('btn-disconnect').onclick = disconnectWS;
        $('btn-clear-logs').onclick = () => {
            $('log-content').innerHTML = '';
        };

        // L1 Button events
        const btnL1 = $('btn-l1');
        btnL1.onmousedown = btnL1.ontouchstart = (e) => { e.preventDefault(); pressL1(); };
        btnL1.onmouseup = btnL1.ontouchend = btnL1.onmouseleave = (e) => { e.preventDefault(); releaseL1(); };

        // R1 Button events
        const btnR1 = $('btn-r1');
        btnR1.onmousedown = btnR1.ontouchstart = (e) => { e.preventDefault(); pressR1(); };
        btnR1.onmouseup = btnR1.ontouchend = btnR1.onmouseleave = (e) => { e.preventDefault(); releaseR1(); };

        // Grip & Release
        $('btn-grip').onmousedown = $('btn-grip').ontouchstart = (e) => { e.preventDefault(); triggerGrip(); };
        $('btn-release').onmousedown = $('btn-release').ontouchstart = (e) => { e.preventDefault(); triggerRelease(); };

        // Keyboard mappings
        const activeKeys = new Set();
        document.body.onkeydown = function(e) {
            if (document.activeElement?.tagName === "INPUT" || document.activeElement?.tagName === "TEXTAREA") return;
            const key = e.key.toUpperCase();
            if(activeKeys.has(key)) return;
            activeKeys.add(key);

            if(key === 'A') pressL1();
            if(key === 'D') pressR1();
            if(key === 'G') triggerGrip();
            if(key === 'R') triggerRelease();
        };

        document.body.onkeyup = function(e) {
            const key = e.key.toUpperCase();
            activeKeys.delete(key);

            if(key === 'A') releaseL1();
            if(key === 'D') releaseR1();
        };

        let joystickY = 0;
        let joystickInterval = null;

        function startJoystickInterval() {
            if (joystickInterval) return;
            joystickInterval = setInterval(function() {
                if (Math.abs(joystickY) > 0.05) {
                    const step = joystickY * 3.0;
                    let calculatedE = Math.round(angles.E + step);
                    calculatedE = Math.max(0, Math.min(180, calculatedE));

                    if (angles.E !== calculatedE) {
                        angles.E = calculatedE;
                        const displayEl = $('elbow-angle-display');
                        if (displayEl) displayEl.innerText = calculatedE + '°';
                        
                        // Send axis movement
                        sendPayload({ cmd: "btn", action: "JOY_MOVE", axis: "E", value: calculatedE });
                        
                        const dirName = joystickY > 0 ? "↑ NAIK" : "↓ TURUN";
                        addLog('SENT', \`JOY → ELBOW: \${calculatedE}° (\${dirName})\`);
                        updateCards();
                    }
                }
            }, 50);
        }

        // NippleJS Joystick Initialization
        function setupNipple() {
            const joystickZone = $('joystick-zone');
            if(!joystickZone || !window.nipplejs) return;

            const manager = window.nipplejs.create({
                zone: joystickZone,
                mode: 'static',
                position: { left: '50%', top: '50%' },
                color: '#00d4ff',
                lockY: true
            });

            startJoystickInterval();

            manager.on('move', function(evt, data) {
                if(!data || !data.vector) return;
                const y = data.vector.y;
                joystickY = y;

                if (y > 0.15) {
                    $('arrow-up').className = 'text-xl font-black text-green-400 text-glow-green scale-125 transition-all';
                    $('arrow-center').className = 'text-xl text-gray-700 transition-all';
                    $('arrow-down').className = 'text-xl text-gray-700 transition-all';
                } else if (y < -0.15) {
                    $('arrow-up').className = 'text-xl text-gray-700 transition-all';
                    $('arrow-center').className = 'text-xl text-gray-700 transition-all';
                    $('arrow-down').className = 'text-xl font-black text-green-400 text-glow-green scale-125 transition-all';
                } else {
                    resetJoystickArrows();
                }
            });

            manager.on('end', function() {
                joystickY = 0;
                resetJoystickArrows();
                sendPayload({ cmd: "btn", action: "JOY_CENTER" }, \`JOY → CENTER, ELBOW hold: \${angles.E}°\`);
            });
        }

        function resetJoystickArrows() {
            $('arrow-up').className = 'text-xl text-gray-700 transition-all';
            $('arrow-center').className = 'text-xl text-white font-black scale-110 transition-all';
            $('arrow-down').className = 'text-xl text-gray-700 transition-all';
        }

        // Initialize elements
        window.onload = function() {
            addLog('SYS', 'Standalone client system initialized.');
            addLog('SYS', 'Double-click to open. Ready to connect on standard local network.');
            updateCards();
            
            // Allow nippleJS network settling
            setTimeout(setupNipple, 200);
        };
    </script>
</body>
</html>`;

    // Download blob execution
    const blob = new Blob([rawHTML], { type: "text/html" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "dashboard.html";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    addLog("SYS", "📥 Standalone 'dashboard.html' downloaded! You can flash or run this file on your ESP32 filesystem.");
  };

  return (
    <div className="bg-[#0a0a0f] text-slate-100 min-h-screen font-rajdhani flex flex-col p-4 md:p-8 antialiased selection:bg-cyan-500/30 selection:text-cyan-200">
      
      {/* BACKGROUND GRID MATRIX EFFEK */}
      <div className="fixed inset-0 bg-[linear-gradient(rgba(0,212,255,0.02)_1px,transparent_1px),linear-gradient(90deg,rgba(0,212,255,0.02)_1px,transparent_1px)] bg-[size:32px_32px] pointer-events-none z-0"></div>

      {/* COMPACT CONTEXT HEADER */}
      <div className="relative z-10 max-w-7xl mx-auto w-full mb-2 flex flex-col md:flex-row justify-between items-center bg-cyan-900/10 border border-cyan-500/10 px-4 py-3 rounded-xl gap-4">
        <div className="flex items-center gap-2.5">
          <div className="w-2.5 h-2.5 rounded-full bg-[#00ff88] animate-pulse"></div>
          <span className="font-orbitron text-xs font-black tracking-widest text-[#00ff88]">
            AI STUDIO PREVIEW WORKSPACE
          </span>
        </div>
        
        <div className="flex flex-wrap items-center gap-3">
          {/* Demo toggle switch */}
          <label className="flex items-center gap-2 bg-slate-900/60 border border-slate-800 px-3 py-1 rounded-lg cursor-pointer hover:border-cyan-500/40 transition">
            <input 
              type="checkbox" 
              checked={isDemoMode}
              onChange={(e) => {
                setIsDemoMode(e.target.checked);
                addLog("SYS", e.target.checked 
                  ? "Switched to local Demo Mode. Simulated feedbacks active." 
                  : "Switched to Direct WebSocket client. Real ESP32 required."
                );
              }}
              className="accent-[#00ff88]"
            />
            <span className="font-mono text-xs font-bold text-slate-300">
              {isDemoMode ? "🟢 Demo Simulator Mode: ON" : "🔴 ESP32 Live Connection: ON"}
            </span>
          </label>

          <button 
            onClick={handleDownloadStandalone}
            className="flex items-center gap-1.5 bg-gradient-to-r from-blue-600/20 to-cyan-500/20 hover:from-blue-600 hover:to-cyan-500 border border-cyan-400/40 hover:text-black font-orbitron font-bold text-xs tracking-wider text-cyan-300 px-4 py-1.5 rounded-lg transition-all duration-300 cursor-pointer shadow-lg hover:shadow-cyan-500/30 active:scale-95"
          >
            <Download className="w-3.5 h-3.5" />
            DOWNLOAD STANDALONE HTML
          </button>
        </div>
      </div>

      <div className="relative z-10 max-w-7xl mx-auto w-full flex-grow flex flex-col gap-5">

        {/* SECTION 1 — HEADER & WEBSOCKET PANEL */}
        <header className="flex flex-col lg:flex-row gap-5 lg:h-[160px] items-stretch select-none relative z-10">
          
          {/* a) Judul */}
          <div className="flex-1 flex flex-col justify-center select-none">
            <h1 className="font-orbitron font-bold text-2xl lg:text-[28px] tracking-[2px] text-[#00d4ff] text-glow-blue uppercase">
              🦾 ARM ROBOT CONTROLLER
            </h1>
            <p className="font-mono text-xs text-[#666] tracking-[1px] mt-1 uppercase">
              SYSTEM OPERATIONAL // ARM_X_4S_SG90
            </p>
            <div className="mt-2 text-slate-500 font-mono text-[10px] flex items-center gap-1">
              <Info className="w-3 h-3 text-slate-400 shrink-0" />
              <span>LOGIC GATEWAY: ACTIVE ON STANDARD ENVIRONMENT</span>
            </div>
          </div>

          {/* b) WebSocket Setup Card */}
          <div className="flex flex-col gap-2 bg-white/[0.05] border border-[#00d4ff]/30 rounded-lg p-3 w-full lg:w-[320px] justify-between">
            <div className="flex items-center justify-between">
              <span className="font-orbitron font-bold text-xs tracking-widest text-[#aaa] select-none">
                WS CONNECTOR
              </span>
              <div className="flex items-center gap-2">
                <div className={`w-2 h-2 rounded-full transition-all duration-300 ${
                  connectionStatus === "connected" ? "bg-[#00ff88] shadow-[0_0_10px_#00ff88] animate-pulse-green" : 
                  connectionStatus === "connecting" ? "bg-yellow-500 animate-pulse-yellow" : 
                  connectionStatus === "reconnecting" ? "bg-amber-600 animate-pulse-yellow" : "bg-[#ff3300] shadow-[0_0_5px_#ff3300] animate-pulse-red"
                }`}></div>
                <span className={`font-orbitron text-xs font-bold tracking-widest uppercase ${
                  connectionStatus === "connected" ? "text-[#00ff88] text-glow-green" : 
                  connectionStatus === "connecting" ? "text-yellow-500 animate-pulse" : 
                  connectionStatus === "reconnecting" ? "text-amber-500 animate-pulse" : "text-[#ff3300]"
                }`}>
                  {connectionStatus === "connected" ? "CONNECTED" : 
                   connectionStatus === "connecting" ? "CONNECTING..." : 
                   connectionStatus === "reconnecting" ? `RECONNECTING... ${reconnectSeconds}s` : "DISCONNECTED"}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <input 
                type="text" 
                value={wsUrl}
                onChange={(e) => setWsUrl(e.target.value)}
                placeholder="ws://192.168.4.1/ws"
                className="bg-[#000] border border-[#333] text-[#00d4ff] font-mono text-[13px] px-2 py-1.5 rounded focus:outline-none focus:border-[#00d4ff] flex-grow"
              />
              <div className="flex gap-2">
                {connectionStatus === "connected" ? (
                  <button 
                    onClick={disconnectWS}
                    className="flex-1 bg-[#ff3300] text-white font-bold uppercase text-[11px] py-1.5 px-3 rounded cursor-pointer hover:opacity-90 active:scale-95 transition-all text-center justify-center items-center flex"
                  >
                    DISCONNECT
                  </button>
                ) : (
                  <button 
                    onClick={() => connectWS(wsUrl)}
                    className="flex-1 bg-[#00ff88] text-black font-bold uppercase text-[11px] py-1.5 px-3 rounded cursor-pointer hover:opacity-90 active:scale-95 transition-all text-center justify-center items-center flex"
                  >
                    CONNECT
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* c) WebSocket Log Box */}
          <div className="flex flex-col bg-[#000] border border-[#1a1a25] rounded-lg text-[11px] text-[#eee] w-full lg:w-[400px] h-[160px] lg:h-auto select-none overflow-hidden">
            <div className="flex justify-between items-center bg-[#111] border-b border-[#222] px-2.5 py-1 text-[10px] text-[#666] font-mono select-none">
              <span className="flex items-center gap-1.5 text-cyan-400 font-semibold tracking-wide">
                <Terminal className="w-3 h-3" /> LOG CONSOLE
              </span>
              <div className="flex items-center gap-4 text-[10px]">
                <span className="font-mono text-[#666] text-[10px]">
                  ↑ Sent: {sentCount} &nbsp;&nbsp; ↓ Recv: {recvCount}
                </span>
                <button 
                  onClick={clearLogs}
                  className="bg-slate-800/40 hover:bg-slate-700/80 text-gray-300 px-2 py-0.5 rounded text-[10px] uppercase font-bold cursor-pointer transition active:scale-95"
                >
                  CLEAR
                </button>
              </div>
            </div>

            {/* Scroll view of logs */}
            <div 
              ref={logContainerRef}
              className="flex-1 p-2 space-y-0.5 font-mono text-[11px] overflow-y-auto leading-normal text-[#eee]"
            >
              {logs.map((log) => {
                let colorStyle = { color: "#ffcc00" }; // default system (yellow)
                if (log.type === "SENT") colorStyle = { color: "var(--neon-blue)" };
                if (log.type === "RECV") colorStyle = { color: "var(--neon-green)" };
                if (log.type === "ERR") colorStyle = { color: "var(--neon-red)" };

                return (
                  <div key={log.id} style={colorStyle} className="whitespace-pre-wrap leading-tight">
                    <span className="text-slate-600 font-bold select-none">[{log.time}] [{log.type}]</span> {log.text}
                  </div>
                );
              })}
              {logs.length === 0 && (
                <div className="text-slate-600 italic text-center py-4">Terminal logs cleared. Waiting for event triggers...</div>
              )}
            </div>
          </div>

        </header>

        {/* SECTION 2 — AREA KONTROL UTAMA */}
        <main className={`grid grid-cols-1 md:grid-cols-[1fr_1.2fr] gap-5 items-stretch transition-all duration-300 ${
          connectionStatus !== "connected" ? "opacity-40 grayscale pointer-events-none cursor-not-allowed select-none" : ""
        }`}>
          
          {/* 🕹️ KOLOM KIRI: Joystick ELBOW */}
          <div className="bg-white/[0.03] border border-[#00d4ff]/10 rounded-xl flex flex-col items-center justify-center p-6 relative select-none">
            <div className="absolute top-4 left-5 text-left uppercase tracking-[1px] hidden sm:block">
              <h2 className="text-[#00d4ff] font-bold text-lg leading-tight text-glow-blue">ARM ELEVATION</h2>
              <span className="text-[10px] text-[#666] font-medium block">ELBOW JOINT CONTROL</span>
            </div>
            
            {/* Live zone joystick */}
            <div className="flex items-center mt-12 sm:mt-8">
              <div 
                id="joystick-zone"
                ref={nippleRef}
                className="nipple-container flex items-center justify-center"
              />
              <div className="flex flex-col gap-10 ml-8 select-none">
                <span className={`text-2xl transition-all duration-200 font-bold ${
                  joystickDirection === "up" ? "text-[#00ff88] text-glow-green scale-110" : "text-[#222]"
                }`}>
                  ▲
                </span>
                <span className={`text-2xl transition-all duration-200 font-bold ${
                  joystickDirection === "center" ? "text-[#00ff88] text-glow-green scale-110" : "text-[#222]"
                }`}>
                  ●
                </span>
                <span className={`text-2xl transition-all duration-200 font-bold ${
                  joystickDirection === "down" ? "text-[#00ff88] text-glow-green scale-110" : "text-[#222]"
                }`}>
                  ▼
                </span>
              </div>
            </div>
            
            <div className="mt-6 text-lg text-glow-blue text-[#00d4ff] font-bold tracking-wider uppercase">
              ELBOW: {angles.E}°
            </div>
          </div>

          {/* Kolom Kanan: 4 Tombol Aksi */}
          <div className="grid grid-cols-2 gap-4 h-full content-center">
            {/* L1 ROTATE LEFT */}
            <button 
              onMouseDown={(e) => { e.preventDefault(); triggerL1Press(); }}
              onMouseUp={(e) => { e.preventDefault(); triggerL1Release(); }}
              onMouseLeave={(e) => { e.preventDefault(); triggerL1Release(); }}
              onTouchStart={(e) => { e.preventDefault(); triggerL1Press(); }}
              onTouchEnd={(e) => { e.preventDefault(); triggerL1Release(); }}
              className={`group flex flex-col justify-center text-left p-5 rounded-xl border-2 transition-all duration-100 select-none cursor-pointer active:scale-95 ${
                isL1Held 
                  ? "bg-[#0088ff] text-black border-[#00ff88]" 
                  : "bg-white/[0.03] border-[#222] text-[#0088ff]"
              }`}
            >
              <span className="text-2xl font-bold mb-1.5 leading-none font-orbitron">L1</span>
              <span className="text-sm font-semibold uppercase tracking-wider text-slate-100">↺ ROTATE LEFT</span>
              <span className="text-[10px] opacity-50 mt-1">[KEY: A]</span>
            </button>

            {/* R1 ROTATE RIGHT */}
            <button 
              onMouseDown={(e) => { e.preventDefault(); triggerR1Press(); }}
              onMouseUp={(e) => { e.preventDefault(); triggerR1Release(); }}
              onMouseLeave={(e) => { e.preventDefault(); triggerR1Release(); }}
              onTouchStart={(e) => { e.preventDefault(); triggerR1Press(); }}
              onTouchEnd={(e) => { e.preventDefault(); triggerR1Release(); }}
              className={`group flex flex-col justify-center text-left p-5 rounded-xl border-2 transition-all duration-100 select-none cursor-pointer active:scale-95 ${
                isR1Held 
                  ? "bg-[#0088ff] text-black border-[#00ff88]" 
                  : "bg-white/[0.03] border-[#222] text-[#0088ff]"
              }`}
            >
              <span className="text-2xl font-bold mb-1.5 leading-none font-orbitron">R1</span>
              <span className="text-sm font-semibold uppercase tracking-wider text-slate-100">ROTATE RIGHT ↻</span>
              <span className="text-[10px] opacity-50 mt-1">[KEY: D]</span>
            </button>

            {/* GRIP BUTTON */}
            <button 
              onMouseDown={(e) => { e.preventDefault(); triggerGrip(); }}
              onTouchStart={(e) => { e.preventDefault(); triggerGrip(); }}
              className={`group flex flex-col justify-center text-left p-5 rounded-xl border-2 transition-all duration-100 select-none cursor-pointer active:scale-95 ${
                angles.G === 0 
                  ? "bg-[#ff8800] text-black border-[#ffcc00] shadow-neon-orange" 
                  : "bg-orange-950/10 border-[#ff8800] text-[#ff8800]"
              }`}
            >
              <span className="text-2xl font-bold mb-1.5 leading-none font-orbitron">🤏 GRIP</span>
              <span className="text-sm font-semibold uppercase tracking-wider text-slate-100">CLOSE CLAW</span>
              <span className="text-[10px] opacity-50 mt-1">[KEY: G]</span>
            </button>

            {/* RELEASE BUTTON */}
            <button 
              onMouseDown={(e) => { e.preventDefault(); triggerRelease(); }}
              onTouchStart={(e) => { e.preventDefault(); triggerRelease(); }}
              className={`group flex flex-col justify-center text-left p-5 rounded-xl border-2 transition-all duration-100 select-none cursor-pointer active:scale-95 ${
                angles.G === 180 
                  ? "bg-[#ff3300] text-white border-[#ff9988] shadow-neon-red" 
                  : "bg-red-950/10 border-[#ff3300] text-[#ff3300]"
              }`}
            >
              <span className="text-2xl font-bold mb-1.5 leading-none font-orbitron">✋ RELEASE</span>
              <span className="text-sm font-semibold uppercase tracking-wider text-slate-100">OPEN CLAW</span>
              <span className="text-[10px] opacity-50 mt-1">[KEY: R]</span>
            </button>
          </div>

        </main>

        {/* SECTION 3 — STATUS PANEL SERVO */}
        <footer className="grid grid-cols-2 lg:grid-cols-4 gap-4 w-full">
          
          {/* Cards Base */}
          <div className={`flex flex-col justify-between bg-white/[0.05] border rounded p-4 h-[150px] transition duration-300 relative select-none ${
            flashB ? "flash-active border-cyan-400/80" : "border-[#1a1a25]"
          }`}>
            <div className="absolute top-0 right-0 py-1 px-2.5 bg-slate-950 font-mono text-[9px] text-[#666] rounded-bl border-l border-b border-[#222]">GPIO 13</div>
            
            <span className="text-xs uppercase tracking-wider text-[#888] font-mono">BASE</span>
            
            <div className="flex justify-between items-baseline select-none">
              <span className="text-2xl font-bold text-[#00d4ff] text-glow-blue">{angles.B}°</span>
            </div>
            
            <div className="h-2 bg-[#000] rounded overflow-hidden w-full select-none">
              <div 
                className="h-full rounded transition-all duration-150" 
                style={{ 
                  width: `${(angles.B / 180) * 100}%`,
                  backgroundColor: "var(--neon-bright-blue)",
                  boxShadow: "0 0 5px var(--neon-bright-blue)"
                }}
              />
            </div>
            
            <div className="flex justify-between text-[10px] text-[#555] select-none font-mono">
              <span>GPIO 13</span>
              <span className="text-[#00ff88] uppercase">{getBIndicatorLabel(angles.B)}</span>
            </div>
          </div>

          {/* Cards Elbow A */}
          <div className={`flex flex-col justify-between bg-white/[0.05] border rounded p-4 h-[150px] transition duration-300 relative select-none ${
            flashEA ? "flash-active border-cyan-400/80" : "border-[#1a1a25]"
          }`}>
            <div className="absolute top-0 right-0 py-1 px-2.5 bg-slate-950 font-mono text-[9px] text-[#666] rounded-bl border-l border-b border-[#222]">GPIO 14</div>
            
            <span className="text-xs uppercase tracking-wider text-[#888] font-mono">ELBOW L (A)</span>
            
            <div className="flex justify-between items-baseline select-none">
              <span className="text-2xl font-bold text-[#00d4ff] text-glow-blue">{angles.E}°</span>
            </div>
            
            <div className="h-2 bg-[#000] rounded overflow-hidden w-full select-none">
              <div 
                className="h-full rounded transition-all duration-150" 
                style={{ 
                  width: `${(angles.E / 180) * 100}%`,
                  backgroundColor: "var(--neon-bright-blue)",
                  boxShadow: "0 0 5px var(--neon-bright-blue)"
                }}
              />
            </div>
            
            <div className="flex justify-between text-[10px] text-[#555] select-none font-mono">
              <span>GPIO 14</span>
              <span className="text-[#00ff88] uppercase">{getEIndicatorLabel(angles.E)}</span>
            </div>
          </div>

          {/* Cards Elbow B (Mirror) */}
          <div className={`flex flex-col justify-between bg-white/[0.05] border rounded p-4 h-[150px] transition duration-300 relative select-none ${
            flashEB ? "flash-active border-cyan-400/80" : "border-[#1a1a25]"
          }`}>
            <div className="absolute top-0 right-0 py-1 px-2.5 bg-slate-950 font-mono text-[9px] text-[#666] rounded-bl border-l border-b border-[#222]">GPIO 27</div>
            
            <span className="text-xs uppercase tracking-wider text-[#888] font-mono">ELBOW R (B)</span>
            
            <div className="flex justify-between items-baseline select-none">
              <span className="text-2xl font-bold text-[#00d4ff] text-glow-blue">{180 - angles.E}°</span>
            </div>
            
            <div className="h-2 bg-[#000] rounded overflow-hidden w-full select-none">
              <div 
                className="h-full rounded transition-all duration-150" 
                style={{ 
                  width: `${((180 - angles.E) / 180) * 100}%`,
                  backgroundColor: "var(--neon-bright-blue)",
                  boxShadow: "0 0 5px var(--neon-bright-blue)"
                }}
              />
            </div>
            
            <div className="flex justify-between text-[10px] text-[#555] select-none font-mono">
              <span>GPIO 27</span>
              <span className="text-[#00ff88] uppercase">MIRROR</span>
            </div>
          </div>

          {/* Cards Gripper */}
          <div className={`flex flex-col justify-between bg-white/[0.05] border rounded p-4 h-[150px] transition duration-300 relative select-none ${
            flashG ? "flash-active" : "border-[#1a1a25]"
          }`} style={{ borderColor: "rgba(255, 136, 0, 0.3)" }}>
            <div className="absolute top-0 right-0 py-1 px-2.5 bg-slate-950 font-mono text-[9px] text-[#666] rounded-bl border-l border-b border-[#222]">GPIO 26</div>
            
            <span className="text-xs uppercase tracking-wider text-[#888] font-mono">GRIPPER</span>
            
            <div className="flex justify-between items-baseline select-none">
              <span className="text-2xl font-bold text-[#00d4ff] text-glow-blue">{angles.G}°</span>
            </div>
            
            <div className="h-2 bg-[#000] rounded overflow-hidden w-full select-none">
              <div 
                className="h-full rounded transition-all duration-150" 
                style={{ 
                  width: `${(angles.G / 180) * 100}%`,
                  backgroundColor: "var(--neon-orange)",
                  boxShadow: "0 0 5px var(--neon-orange)"
                }}
              />
            </div>
            
            <div className="flex justify-between text-[10px] text-[#555] select-none font-mono">
              <span>GPIO 26</span>
              <span className="uppercase" style={{ color: "var(--neon-orange)" }}>
                {getGIndicatorLabel(angles.G) === "MENUTUP 🤏" ? "MENUTUP" : getGIndicatorLabel(angles.G) === "TERBUKA ✋" ? "TERBUKA" : "SEBAGIAN"}
              </span>
            </div>
          </div>

        </footer>

        {/* MOCK HARDWARE FOOTER CONTEXT */}
        <div className="mt-2 text-center text-slate-600 font-mono text-[10px] flex justify-center items-center gap-3 select-none">
          <span>⚙️ HARDWARE MATRIX: 4x SG90 SERVOS</span>
          <span>•</span>
          <span>⚡ BUS CURRENT: ~1.2A</span>
          <span>•</span>
          <span>🔌 LOGIC GATEWAY: ACTIVE</span>
        </div>


      </div>
    </div>
  );
}
