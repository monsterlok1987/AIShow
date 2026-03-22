import React from 'react';
import { Home, Settings, Compass, Key, Sparkles } from 'lucide-react';

interface SidebarProps {
  view: 'main' | 'settings';
  setView: (view: 'main' | 'settings') => void;
  activeTab: 'system' | 'agents' | 'logs' | 'vip' | 'admin';
  setActiveTab: (tab: 'system' | 'agents' | 'logs' | 'vip' | 'admin') => void;
  currentTheme: any;
  userProfile: any;
}

export const Sidebar: React.FC<SidebarProps> = ({ view, setView, activeTab, setActiveTab, currentTheme, userProfile }) => {
  return (
    <aside className="hidden md:flex w-20 flex-col items-center py-8 border-r border-white/5 shrink-0" style={{ backgroundColor: currentTheme.card }}>
      <div 
        className="w-12 h-12 rounded-2xl flex items-center justify-center mb-12 shadow-lg transition-all"
        style={{ backgroundColor: currentTheme.primary, boxShadow: `0 0 20px ${currentTheme.glow}` }}
      >
        <span className="font-black text-sm tracking-tighter" style={{ color: currentTheme.bg }}>AIS</span>
      </div>
      
      <nav className="flex flex-col gap-8 flex-1">
        <Home 
          onClick={() => { setView('main'); }}
          className="cursor-pointer transition-all hover:scale-110" 
          style={{ color: view === 'main' ? currentTheme.primary : currentTheme.accent, opacity: view === 'main' ? 1 : 0.6 }} 
          size={28} 
        />
        <Compass 
          onClick={() => { setView('settings'); setActiveTab('agents'); }}
          className="cursor-pointer transition-all hover:scale-110" 
          style={{ color: (view === 'settings' && activeTab === 'agents') ? currentTheme.primary : currentTheme.accent, opacity: (view === 'settings' && activeTab === 'agents') ? 1 : 0.6 }} 
          size={28} 
        />
        {userProfile?.role === 'admin' && (
          <Key 
            onClick={() => { setView('settings'); setActiveTab('admin'); }}
            className="cursor-pointer transition-all hover:scale-110" 
            style={{ color: (view === 'settings' && activeTab === 'admin') ? currentTheme.primary : currentTheme.accent, opacity: (view === 'settings' && activeTab === 'admin') ? 1 : 0.6 }} 
            size={28} 
          />
        )}
      </nav>

      <div className="pt-8 border-t border-white/5">
        <Settings 
          onClick={() => { setView('settings'); setActiveTab('system'); }}
          className="cursor-pointer transition-all hover:scale-110" 
          style={{ color: (view === 'settings' && activeTab === 'system') ? currentTheme.primary : currentTheme.accent, opacity: (view === 'settings' && activeTab === 'system') ? 1 : 0.6 }} 
          size={28} 
        />
      </div>
    </aside>
  );
};
