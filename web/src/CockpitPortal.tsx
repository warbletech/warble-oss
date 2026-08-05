import React, { useState, useEffect } from 'react';
import { Terminal, Shield, Zap, Activity, Cpu, ArrowLeft, Radio } from 'lucide-react';

const FLOCK_AGENTS = [
  { id: 'Agent-Alpha', role: 'Telemetry Analysis', status: 'active', color: 'text-cyan-400', bg: 'bg-cyan-400' },
  { id: 'Agent-Beta', role: 'Predictive Maintenance', status: 'active', color: 'text-purple-400', bg: 'bg-purple-400' },
  { id: 'Agent-Gamma', role: 'Pit Strategy Optimization', status: 'idle', color: 'text-yellow-400', bg: 'bg-yellow-400' },
  { id: 'Agent-Delta', role: 'Aerodynamics Simulation', status: 'active', color: 'text-green-400', bg: 'bg-green-400' },
];

const F1_LOGS = [
  '[SYS] Telemetry stream initialized for Car #44...',
  '[ENG] MGU-H efficiency at 92.4% - nominal.',
  '[AERO] Downforce adjustment suggested at turn 4.',
  '[TYRE] Rear-left temperature rising - expected degradation in 3 laps.',
  '[STRAT] Box in 4 laps for Hard compound.',
  '[WARN] Micro-vibrations detected in front-right suspension.',
  '[SYS] Synchronizing Flock Army models...'
];

export default function CockpitPortal({ onBack }: { onBack: () => void }) {
  const [logs, setLogs] = useState<string[]>([]);
  
  useEffect(() => {
    let i = 0;
    const interval = setInterval(() => {
      if (i < F1_LOGS.length) {
        setLogs(prev => [...prev, F1_LOGS[i]]);
        i++;
      } else {
        setLogs(prev => [...prev.slice(1), `[LIVE] Processing sector ${Math.floor(Math.random() * 3) + 1} micro-sector times...`]);
      }
    }, 1500);
    return () => clearInterval(interval);
  }, []);

  return (
    <div 
      className="min-h-screen text-[#c8d4f0] font-sans selection:bg-[#4f8ef7]/30 selection:text-white p-6 md:p-12 relative overflow-hidden"
      style={{ 
        backgroundImage: 'url(/cockpit_logo.jpg)', 
        backgroundSize: 'cover', 
        backgroundPosition: 'center',
        backgroundAttachment: 'fixed'
      }}
    >
      {/* Dark overlay to make content readable over the image */}
      <div className="absolute inset-0 bg-[#050810]/85 z-0 pointer-events-none" />
      
      <div className="relative z-10">
      {/* Header */}
      <header className="flex items-center justify-between mb-12 animate-in fade-in slide-in-from-top-4 duration-500">
        <div className="flex items-center gap-4">
          <button 
            onClick={onBack}
            className="p-2 rounded-full bg-[#1a2540] hover:bg-[#2a3550] transition-colors group"
          >
            <ArrowLeft className="w-5 h-5 text-white group-hover:-translate-x-1 transition-transform" />
          </button>
          <h1 className="text-3xl font-black text-white flex items-center gap-3">
            Cockpit Portal <span className="text-[#3a4a6a] font-normal">|</span> 
            <span className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-red-500 to-orange-500">
              F1 Command
            </span>
          </h1>
        </div>
        <div className="flex items-center gap-3 px-4 py-2 rounded-full border border-red-500/30 bg-red-500/10 hover:bg-red-500/20 transition-colors cursor-default">
          <span className="relative flex h-2.5 w-2.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500"></span>
          </span>
          <span className="text-red-400 text-sm font-bold tracking-wider">LIVE RACE OPS</span>
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 max-w-7xl mx-auto">
        
        {/* Flock Army Panel */}
        <div className="lg:col-span-1 space-y-6 animate-in fade-in slide-in-from-left-4 duration-700">
          <div className="flex items-center gap-2 text-white font-bold text-lg border-b border-[#1a2540] pb-4">
            <Cpu className="w-5 h-5 text-[#4f8ef7]" /> Flock Army Roster
          </div>
          <div className="grid grid-cols-1 gap-4">
            {FLOCK_AGENTS.map((agent) => (
              <div 
                key={agent.id} 
                className="group relative p-5 rounded-2xl border border-[#1a2540] bg-[#0c1120] hover:bg-[#0f1628] transition-all duration-300 hover:scale-[1.02] hover:shadow-lg hover:shadow-[#4f8ef7]/10"
              >
                <div className="absolute inset-0 bg-gradient-to-r from-white/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity rounded-2xl pointer-events-none" />
                <div className="flex justify-between items-start mb-2">
                  <div className="font-mono font-bold text-white text-sm group-hover:text-[#4f8ef7] transition-colors">{agent.id}</div>
                  <div className={`flex items-center gap-1.5 text-xs font-bold ${agent.color}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${agent.bg} ${agent.status === 'active' ? 'animate-pulse' : ''}`} />
                    {agent.status.toUpperCase()}
                  </div>
                </div>
                <div className="text-xs text-[#8898b8] group-hover:text-white transition-colors">{agent.role}</div>
              </div>
            ))}
          </div>
        </div>

        {/* F1 Telemetry Logs */}
        <div className="lg:col-span-2 space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-700">
          <div className="flex items-center justify-between border-b border-[#1a2540] pb-4">
            <div className="flex items-center gap-2 text-white font-bold text-lg">
              <Activity className="w-5 h-5 text-red-500 group-hover:scale-110 transition-transform" /> Live F1 Telemetry Log
            </div>
            <div className="flex items-center gap-2 text-xs font-mono text-[#3a4a6a]">
              <Radio className="w-4 h-4 animate-pulse text-green-500" /> SECURE UPLINK
            </div>
          </div>
          
          <div className="relative rounded-2xl border border-[#1a2540] bg-[#080c14] p-6 h-[500px] overflow-hidden flex flex-col justify-end shadow-inner hover:border-[#2a3550] transition-colors duration-300">
            <div className="absolute top-0 left-0 w-full h-12 bg-gradient-to-b from-[#080c14] to-transparent z-10 pointer-events-none" />
            <div className="space-y-3 font-mono text-sm z-0">
              {logs.map((log, index) => (
                <div 
                  key={index} 
                  className="animate-in fade-in slide-in-from-bottom-2 duration-300"
                >
                  <span className="text-[#3a4a6a] mr-3">
                    {new Date().toISOString().substring(11, 23)}
                  </span>
                  <span className={
                    log.includes('[WARN]') ? 'text-yellow-400 font-bold' :
                    log.includes('[STRAT]') ? 'text-purple-400' :
                    log.includes('[LIVE]') ? 'text-green-400' :
                    'text-[#c8d4f0]'
                  }>
                    {log}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

      </div>
        </div>
      </div>
    </div>
  );
}
