/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { Home, Library, Store, Settings, Image as ImageIcon, Video, Plus, Download, Share2, Trash2, User, Compass, Sparkles, Maximize2, Layers, MoreVertical, ChevronDown, Globe, Key, FolderOpen, Palette, Check, RefreshCw, Copy, ExternalLink, Zap, Eye, X, ArrowLeft, Camera } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { GoogleGenAI } from "@google/genai";
import { auth, db, logout, getUserProfile, useActivationCode, UserProfile, registerWithEmail, loginWithEmail, generateActivationCode, getAllActivationCodes, ActivationCode, generateBatchActivationCodes, getAllUsers, updateUserVipUntil, deleteActivationCode, toggleActivationCodeStatus, batchDeleteActivationCodes, batchToggleActivationCodesStatus, updateUserProfilePhoto } from './firebase';
import { onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import { Timestamp } from 'firebase/firestore';
import { Sidebar } from './components/Sidebar';
import { ActivationComponent } from './components/Activation';

// --- 类型定义 ---
type Mode = 'image' | 'video';
type ThemeStyle = 'obsidian' | 'glacial' | 'aurora' | 'morandi' | 'vaporwave';

interface ApiConfig {
  apiKey: string;
  baseUrl: string;
}

type Strategy = 'global' | 'custom';

interface ServiceConfig extends ApiConfig {
  strategy: Strategy;
  model: string;
  manualModel?: string;
  provider?: 'Google' | 'Dashscope' | 'GrsAI' | 'Yunwu';
}

interface LogEntry {
  id: string;
  timestamp: string;
  type: 'info' | 'error' | 'success' | 'warning';
  content: string;
  data?: any;
}

interface AppSettings {
  appearance: ThemeStyle;
  outputDirectory: string;
  globalProvider: 'Google' | 'Dashscope' | 'GrsAI' | 'Yunwu';
  useAgent: boolean;
  globalConfig: ApiConfig;
  llm: ServiceConfig;
  image: ServiceConfig;
  video: ServiceConfig;
}

interface Agent {
  id: string;
  name: string;
  description: string;
  usage: string;
  promptLogic: (input: string) => string;
  isCustom?: boolean;
  icon?: React.ReactNode;
}

interface Creation {
  id: string;
  url: string;
  type: Mode;
  prompt: string;
  timestamp: number;
  referenceImages?: string[];
}

// --- 常量配置 ---
const THEMES: Record<ThemeStyle, { name: string, primary: string, primaryGradient?: string, accent: string, text: string, glow: string, bg: string, card: string }> = {
  obsidian: { 
    name: '极客黑金 (Obsidian & Gold)', 
    primary: '#FFB800', 
    accent: '#8E8E93',
    text: '#FFFFFF', 
    glow: 'rgba(255,184,0,0.2)', 
    bg: '#0A0A0B', 
    card: '#161618' 
  },
  glacial: { 
    name: '极地冰川 (Glacial Frost)', 
    primary: '#007AFF', 
    accent: '#5AC8FA',
    text: '#1C1C1E', 
    glow: 'rgba(0,122,255,0.2)', 
    bg: '#F0F4F8', 
    card: 'rgba(255, 255, 255, 0.7)' 
  },
  aurora: { 
    name: '暗夜极光 (Midnight Aurora)', 
    primary: '#7928CA', 
    primaryGradient: 'linear-gradient(135deg, #7928CA 0%, #FF0080 100%)',
    accent: '#00DFD8',
    text: '#F0F6FC', 
    glow: 'rgba(121,40,202,0.2)', 
    bg: '#0D1117', 
    card: '#161B22' 
  },
  morandi: { 
    name: '莫兰迪极简 (Morandi)', 
    primary: '#6B705C', 
    accent: '#A5A58D',
    text: '#3F4238', 
    glow: 'rgba(107,112,92,0.2)', 
    bg: '#E5E5E2', 
    card: '#F5F5F3' 
  },
  vaporwave: { 
    name: '蒸汽波幻境 (Vaporwave)', 
    primary: '#F0FF00', 
    accent: '#FF00FF',
    text: '#FFFFFF', 
    glow: 'rgba(240,255,0,0.2)', 
    bg: '#120422', 
    card: '#1F0B35' 
  },
};

const AGENTS: Agent[] = [
  { 
    id: 'visual-director', 
    name: '高级视觉总监', 
    description: '智能视觉克隆，精准构图与光影提取',
    usage: '上传产品原图与参考图。我将提取参考图的构图、文字坐标及光影，并精准应用在产品细节上。',
    promptLogic: (s) => `[Layout Logic]: 基于1000坐标系排版. [Pose Note]: 模特姿势适配参考图. [Final Prompt]: 高级视觉克隆, 影棚级光影, 材质细节锁定, ${s}` 
  },
  { 
    id: 'e-com-artist', 
    name: '顶尖电商美工', 
    description: '超长比例详情页，一次性渲染四个模块',
    usage: '适合9:32或1:5长图。我将生成包含品牌英雄视角、场景交互、质感特写、结构解构的垂直长图。',
    promptLogic: (s) => `电商全流程详情页垂直长图, 极长比例, 四个物理分割分镜, 科技美学, 材质一致性, ${s}` 
  },
  { 
    id: 'industrial-scanner', 
    name: '工业3D扫描重构仪', 
    description: '服装平铺重构，消除褶皱与阴影',
    usage: '我将执行真空平压逻辑，消除所有动态褶皱，呈现1:1面料质感与零阴影纯白背景。',
    promptLogic: (s) => `服装平铺重构, 真空平压, 零阴影纯白背景, 工业规格, 90度俯视, ${s}` 
  },
  { 
    id: 'photo-restorer', 
    name: '历史影像修复专家', 
    description: '老照片超高清修复，还原真实神态',
    usage: '将老照片重新打造为超高清数字影像。我将修复裂纹、偏色，并基于解剖学还原面部细节。',
    promptLogic: (s) => `超分辨率修复, 历史影像还原, 真实五官重建, 胶片颗粒保留, ${s}` 
  },
  { 
    id: 'pixel-clone', 
    name: '像素源克隆专家', 
    description: '面部ID+服饰+姿势三维合成',
    usage: '我将完美融合图0的面部、图1的服饰与图2的姿势，确保身份与单品100%还原。',
    promptLogic: (s) => `像素级身份克隆, 服饰100%还原, 姿势迁移, 影棚摄影, ${s}` 
  },
  { 
    id: 'auto-framing', 
    name: '景别判定专家', 
    description: '根据品类自动锁定最佳构图',
    usage: '我将根据服装品类自动决定出图范围（如裤子锁定下半身），并执行零污染换装策略。',
    promptLogic: (s) => `自动化景别判定, 100%像素提取, 零污染换装, 灰白背景墙, ${s}` 
  },
];

// --- 常量配置 ---
const PROVIDER_MODELS = {
  Google: {
    llm: ['gemini-3.1-pro-preview', 'gemini-3-flash-preview'],
    image: ['gemini-3.1-flash-image-preview', 'gemini-2.5-flash-image'],
    video: ['veo-3.1-fast-generate-preview', 'veo-3.1-generate-preview']
  },
  GrsAI: {
    llm: ['nano-banana-fast', 'nano-banana', 'gemini-3.1-pro', 'gemini-3-pro', 'gemini-2.5-pro'],
    image: ['nano-banana-fast', 'nano-banana', 'nano-banana-2', 'nano-banana-pro', 'nano-banana-pro-4k-vip', 'nano-banana-2-4k-cl'],
    video: ['sora-2', 'veo3.1-fast', 'veo3.1-pro']
  },
  Yunwu: {
    llm: [
      'gemini-3-pro-preview', 'gemini-3-pro-preview-thinking', 'gpt-5-mini', 'gpt-5.2', 
      'deepseek-v3.2', 'deepseek-v3.2-fast', 'doubao-seed-1-6-vision-250815', 
      'doubao-seed-1-6-thinking-250715', 'gemini-2.5-pro-all', 'gemini-2.5-flash-all'
    ],
    image: [
      'gemini-3.1-flash-image-preview', 'gemini-3-pro-image-preview', 'gemini-2.5-flash-image', 
      'doubao-seedream-5-0-260128', 'doubao-seedream-4-5-251128', 'doubao-seedream-4-0-250828'
    ],
    video: [
      'veo_3_1-4K', 'veo_3_1-fast-4K', 'veo_3_1', 'veo3.1-pro-4k', 
      'sora-2-all', 'sora-2-pro-all', 'sora-2-vip-all',
      'grok-video-3-15s', 'grok-video-3-10s', 'grok-video-3'
    ]
  },
  Dashscope: {
    llm: ['qwen-max', 'qwen-plus', 'qwen-turbo', 'qwen-long'],
    image: ['wanx-v1', 'wanx-v2'],
    video: ['wanx-v1-video']
  }
};

const MODEL_DISPLAY_NAMES: Record<string, string> = {
  'gemini-3.1-flash-image-preview': 'Nanobanana 2',
  'gemini-3-pro-image-preview': 'Nanobanana pro',
  'gemini-2.5-flash-image': 'Nanobanana',
  'doubao-seedream-5-0-260128': 'seedream 5.0',
  'doubao-seedream-4-0-250828': 'seedream 4.0',
  'doubao-seedream-4-5-251128': 'seedream 4.5',
  'veo_3_1-4K': 'veo3.1-4k',
  'veo_3_1-fast-4K': 'veo3.1fast-4k',
  'veo_3_1': 'veo3.1',
  'veo3.1-pro-4k': 'veo3.1-pro4k',
  'grok-video-3-15s': 'grok 15s',
  'grok-video-3-10s': 'grok 10s',
  'grok-video-3': 'grok 5s'
};

const PROVIDER_URLS = {
  'Google': '',
  'Dashscope': 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  'GrsAI': 'https://grsaiapi.com/v1',
  'Yunwu': 'https://api.yunwu.ai/v1'
};

export default function App() {
  // 状态管理
  const [view, setView] = useState<'main' | 'settings'>('main');
  const [mode, setMode] = useState<Mode>('image');
  const [prompt, setPrompt] = useState('');
  const [selectedAgent, setSelectedAgent] = useState<Agent>(AGENTS[0]);
  
  // 设置状态
  const [settings, setSettings] = useState<AppSettings>({
    appearance: 'obsidian',
    outputDirectory: 'C:/Users/AIShow/Output',
    globalProvider: 'Yunwu',
    useAgent: true,
    globalConfig: { apiKey: '', baseUrl: 'https://api.yunwu.ai/v1' },
    llm: { strategy: 'global', apiKey: '', baseUrl: 'https://api.yunwu.ai/v1', model: 'gemini-3-pro-preview' },
    image: { strategy: 'global', apiKey: '', baseUrl: 'https://api.yunwu.ai/v1', model: 'gemini-3.1-flash-image-preview' },
    video: { strategy: 'global', apiKey: '', baseUrl: 'https://api.yunwu.ai/v1', model: 'veo_3_1-4K' },
  });

  // 辅助函数：获取当前生效的供应商
  const getActiveProvider = (targetMode: Mode | 'llm'): keyof typeof PROVIDER_MODELS => {
    const serviceKey = targetMode === 'llm' ? 'llm' : targetMode;
    const strategy = settings[serviceKey].strategy;
    if (strategy === 'global') return settings.globalProvider;
    
    // 如果自定义策略中显式指定了供应商，则使用它
    if (settings[serviceKey].provider) return settings[serviceKey].provider as any;
    
    const baseUrl = settings[serviceKey].baseUrl;
    if (!baseUrl || baseUrl === '') return 'Google';
    if (baseUrl.includes('grsai')) return 'GrsAI';
    if (baseUrl.includes('yunwu') || baseUrl.includes('api.yunwu.ai')) return 'Yunwu';
    if (baseUrl.includes('dashscope')) return 'Dashscope';
    return 'Google'; // 默认回退
  };

  const getAvailableModels = (targetMode: Mode | 'llm') => {
    const provider = getActiveProvider(targetMode);
    const serviceKey = targetMode === 'llm' ? 'llm' : targetMode;
    const baseModels = PROVIDER_MODELS[provider][serviceKey] || [];
    return [...baseModels, 'Custom'];
  };

  const [selectedModel, setSelectedModel] = useState('');

  // 当模式或设置改变时，自动更新选中的模型
  useEffect(() => {
    const models = getAvailableModels(mode);
    if (models.length > 0 && !models.includes(selectedModel)) {
      setSelectedModel(models[0]);
    }
  }, [mode, settings.globalProvider, settings.llm.strategy, settings.image.strategy, settings.video.strategy, settings.llm.provider, settings.image.provider, settings.video.provider]);

  const [imageResolution, setImageResolution] = useState('1k');
  const [videoResolution, setVideoResolution] = useState('1080p');
  const [aspectRatio, setAspectRatio] = useState('1:1');
  const [videoDuration, setVideoDuration] = useState<number>(5);
  const [creations, setCreations] = useState<Creation[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const generationLock = useRef(false); // 物理锁：防止 React 异步状态导致的重复触发
  const longPressTimer = useRef<NodeJS.Timeout | null>(null);
  const isLongPress = useRef(false);
  const [isMobile, setIsMobile] = useState(false);
  const [mobileTab, setMobileTab] = useState<'create' | 'gallery'>('create');
  const [showAgentList, setShowAgentList] = useState(false);
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  const [uploadedImages, setUploadedImages] = useState<string[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [debugResponse, setDebugResponse] = useState<any>(null);
  const [showDebugModal, setShowDebugModal] = useState(false);
  const [enlargedImage, setEnlargedImage] = useState<string | null>(null);
  
  // Firebase 状态
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [isExpired, setIsExpired] = useState(false);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [activationCode, setActivationCode] = useState('');
  const [isActivating, setIsActivating] = useState(false);

  // 登录注册状态
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authUsername, setAuthUsername] = useState('');
  const [authCode, setAuthCode] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // 管理员状态
  const [adminCodes, setAdminCodes] = useState<ActivationCode[]>([]);
  const [selectedCodes, setSelectedCodes] = useState<string[]>([]);
  const [adminUsers, setAdminUsers] = useState<UserProfile[]>([]);
  const [batchCount, setBatchCount] = useState(5);
  const [showVerificationModal, setShowVerificationModal] = useState(false);
  const [isGeneratingCode, setIsGeneratingCode] = useState(false);

  // Settings view state (moved up to avoid remount issues)
  const [activeTab, setActiveTab] = useState<'system' | 'agents' | 'logs' | 'vip' | 'admin'>('system');
  const [newAgent, setNewAgent] = useState({ name: '', description: '', usage: '', rules: '' });

  const fileInputRef = useRef<HTMLInputElement>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  const [lastResult, setLastResult] = useState<{ type: 'text' | 'image' | 'video', content: string } | null>(null);

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;

    // Reset input value to allow selecting the same file again
    e.target.value = '';

    addLog('info', '正在处理头像...');

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        // Create Canvas for compression
        const canvas = document.createElement('canvas');
        const MAX_SIZE = 400; // Limit max dimension
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > MAX_SIZE) {
            height *= MAX_SIZE / width;
            width = MAX_SIZE;
          }
        } else {
          if (height > MAX_SIZE) {
            width *= MAX_SIZE / height;
            height = MAX_SIZE;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, width, height);

        // Convert to high quality JPEG (Base64)
        const compressedBase64 = canvas.toDataURL('image/jpeg', 0.8);
        
        // Execute upload
        (async () => {
          try {
            addLog('info', '正在同步到云端...');
            await updateUserProfilePhoto(user.uid, compressedBase64);
            const profile = await getUserProfile(user.uid);
            if (profile) {
              setUserProfile(profile);
              addLog('success', '头像更新成功！');
            }
          } catch (error: any) {
            addLog('error', `上传失败: ${error.message}`);
          }
        })();
      };
      img.src = event.target?.result as string;
    };
    reader.onerror = () => addLog('error', '读取文件失败');
    reader.readAsDataURL(file);
  };

  const addLog = (type: LogEntry['type'], content: string, data?: any) => {
    const newLog: LogEntry = {
      id: Math.random().toString(36).substr(2, 9),
      timestamp: new Date().toLocaleTimeString(),
      type,
      content,
      data
    };
    setLogs(prev => [newLog, ...prev].slice(0, 100));
  };

  // Firebase Auth 监听
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        try {
          const profile = await getUserProfile(firebaseUser.uid);
          setUserProfile(profile);
          if (profile) {
            addLog('success', `欢迎回来, ${profile.username || firebaseUser.email}`);
            const vipUntil = profile.vipUntil?.toDate();
            if (vipUntil && vipUntil < new Date()) {
              setIsExpired(true);
            } else {
              setIsExpired(false);
            }
          }
        } catch (error) {
          addLog('error', '获取用户信息失败');
        }
      } else {
        setUserProfile(null);
        setIsExpired(false);
      }
      setIsAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  const handleActivate = async () => {
    if (!user) {
      addLog('warning', '请先登录账号');
      return;
    }
    if (!activationCode) return;
    setIsActivating(true);
    try {
      await useActivationCode(activationCode, user.uid);
      addLog('success', '激活成功！欢迎成为 VIP 会员');
      setActivationCode('');
      const profile = await getUserProfile(user.uid);
      setUserProfile(profile);
    } catch (error) {
      addLog('error', error instanceof Error ? error.message : '激活失败');
    } finally {
      setIsActivating(false);
    }
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError(null);
    try {
      if (authMode === 'register') {
        await registerWithEmail(authEmail, authPassword, authUsername, authCode);
        setShowVerificationModal(true);
        addLog('success', '注册成功！请前往邮箱查收激活邮件');
      } else {
        await loginWithEmail(authEmail, authPassword);
        addLog('success', '登录成功');
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : '认证失败';
      addLog('error', msg);
      setAuthError(msg);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleGenerateBatch = async (type: ActivationCode['type']) => {
    setIsGeneratingCode(true);
    try {
      await generateBatchActivationCodes(type, batchCount);
      addLog('success', `批量生成 ${batchCount} 个激活码成功`);
      const codes = await getAllActivationCodes();
      setAdminCodes(codes);
    } catch (error) {
      addLog('error', '批量生成激活码失败');
    } finally {
      setIsGeneratingCode(false);
    }
  };

  const handleGenerateCode = async (type: ActivationCode['type']) => {
    setIsGeneratingCode(true);
    try {
      const code = await generateActivationCode(type);
      addLog('success', `生成激活码成功: ${code}`);
      const codes = await getAllActivationCodes();
      setAdminCodes(codes);
    } catch (error) {
      addLog('error', '生成激活码失败');
    } finally {
      setIsGeneratingCode(false);
    }
  };

  useEffect(() => {
    if (userProfile?.role === 'admin' && activeTab === 'admin') {
      getAllActivationCodes().then(setAdminCodes);
      getAllUsers().then(setAdminUsers);
    }
  }, [userProfile, activeTab]);

  const renderLoginView = () => (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-xl">
      <motion.div 
        initial={{ opacity: 0, scale: 0.9, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="w-full max-w-md bg-[#161618] border border-white/10 rounded-3xl p-8 shadow-2xl"
      >
        <div className="text-center mb-8">
          <div className="w-16 h-16 bg-primary/20 rounded-2xl flex items-center justify-center mx-auto mb-4 border border-white/10">
            <span className="font-black text-xl tracking-tighter text-primary" style={{ color: currentTheme.primary }}>AIS</span>
          </div>
          <h1 className="text-2xl font-bold mb-2">AIShow</h1>
          <p className="text-sm opacity-60">
            {authMode === 'login' ? '欢迎回来，请登录您的账号' : '新用户注册需联系管理员获取激活码'}
          </p>
        </div>

        <form onSubmit={handleAuth} className="space-y-4">
          {authError && (
            <div className="bg-red-500/10 border border-red-500/20 text-red-500 text-xs p-3 rounded-xl mb-4">
              {authError}
            </div>
          )}
          {authMode === 'register' && (
            <>
              <div>
                <label className="block text-xs font-medium opacity-60 mb-1.5 ml-1">用户名 (Username)</label>
                <input 
                  type="text"
                  required
                  value={authUsername}
                  onChange={(e) => setAuthUsername(e.target.value)}
                  className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-sm outline-none focus:border-primary transition-colors"
                  placeholder="您的称呼"
                />
              </div>
              {authEmail !== 'monsterlok1987@gmail.com' && (
                <div>
                  <label className="block text-xs font-medium opacity-60 mb-1.5 ml-1">激活码 (Activation Code)</label>
                  <input 
                    type="text"
                    required
                    value={authCode}
                    onChange={(e) => setAuthCode(e.target.value)}
                    className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-sm outline-none focus:border-primary transition-colors"
                    placeholder="联系管理员获取"
                  />
                </div>
              )}
            </>
          )}
          <div>
            <label className="block text-xs font-medium opacity-60 mb-1.5 ml-1">邮箱 (Email)</label>
            <input 
              type="email"
              required
              value={authEmail}
              onChange={(e) => setAuthEmail(e.target.value)}
              className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-sm outline-none focus:border-primary transition-colors"
              placeholder="example@gmail.com"
            />
          </div>
          <div>
            <label className="block text-xs font-medium opacity-60 mb-1.5 ml-1">密码 (Password)</label>
            <input 
              type="password"
              required
              value={authPassword}
              onChange={(e) => setAuthPassword(e.target.value)}
              className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-sm outline-none focus:border-primary transition-colors"
              placeholder="••••••••"
            />
          </div>

          <button 
            type="submit"
            disabled={authLoading}
            className="w-full py-3.5 rounded-xl bg-primary text-bg font-bold hover:scale-[1.02] active:scale-95 transition-all disabled:opacity-50 disabled:hover:scale-100 mt-4"
            style={{ backgroundColor: currentTheme.primary, color: currentTheme.bg }}
          >
            {authLoading ? '处理中...' : (authMode === 'login' ? '立即登录' : '提交注册')}
          </button>
        </form>

        <div className="mt-8 pt-6 border-t border-white/5 text-center">
          <button 
            onClick={() => setAuthMode(authMode === 'login' ? 'register' : 'login')}
            className="text-xs opacity-60 hover:opacity-100 transition-opacity"
          >
            {authMode === 'login' ? '没有账号？联系管理员获取激活码注册' : '已有账号？返回登录'}
          </button>
          <div className="mt-4 p-3 bg-primary/5 border border-primary/10 rounded-xl">
            <p className="text-[10px] text-primary/80 font-medium">
              如需购买激活码请联系作者VX：147707568
            </p>
          </div>
        </div>
      </motion.div>
    </div>
  );

  const renderVerificationView = () => (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-xl">
      <motion.div 
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        className="w-full max-w-md bg-[#161618] border border-white/10 rounded-3xl p-8 text-center shadow-2xl"
      >
        <div className="w-16 h-16 bg-yellow-500/20 rounded-2xl flex items-center justify-center mx-auto mb-6 border border-yellow-500/10">
          <Eye size={32} className="text-yellow-500" />
        </div>
        <h1 className="text-2xl font-bold mb-4">等待邮箱验证</h1>
        <p className="text-sm opacity-60 mb-8 leading-relaxed">
          恭喜您注册成为AIShow的VIP用户，请点击下方按钮进行验证！<br/>
          验证邮件已发送至 <span className="text-primary font-bold" style={{ color: currentTheme.primary }}>{user?.email}</span>
        </p>
        <div className="space-y-4">
          <button 
            onClick={() => window.location.reload()}
            className="w-full py-3.5 rounded-xl bg-primary text-bg font-bold hover:scale-[1.02] transition-all"
            style={{ backgroundColor: currentTheme.primary, color: currentTheme.bg }}
          >
            立即激活 (验证后点击)
          </button>
          <button 
            onClick={async () => {
              if (user) {
                try {
                  const { sendEmailVerification } = await import('firebase/auth');
                  await sendEmailVerification(user);
                  addLog('success', '验证邮件已重发');
                  alert('验证邮件已重发，请检查您的收件箱');
                } catch (error) {
                  addLog('error', '重发失败，请稍后再试');
                }
              }
            }}
            className="w-full py-3.5 rounded-xl bg-white/5 border border-white/10 font-bold hover:bg-white/10 transition-all"
          >
            重发验证邮件
          </button>
          <button 
            onClick={() => logout()}
            className="w-full py-3.5 rounded-xl bg-white/5 border border-white/10 font-bold hover:bg-white/10 transition-all text-red-400"
          >
            退出登录
          </button>
        </div>
      </motion.div>
    </div>
  );

  // 临时设置状态，用于设置界面编辑
  const [tempSettings, setTempSettings] = useState<AppSettings>(settings);

  // 当进入设置界面时，同步临时设置
  useEffect(() => {
    if (view === 'settings') {
      setTempSettings(settings);
    }
  }, [view, settings]);

  const handleSaveSettings = () => {
    setSettings(tempSettings);
    addLog('success', '系统设置已保存');
    // 可以在这里添加持久化逻辑，如 localStorage
    localStorage.setItem('morphix_settings', JSON.stringify(tempSettings));
  };

  // 初始加载设置
  useEffect(() => {
    const saved = localStorage.getItem('morphix_settings');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        setSettings(parsed);
        setTempSettings(parsed);
      } catch (e) {
        console.error("Failed to load settings", e);
      }
    }
  }, []);

  const [customAgents, setCustomAgents] = useState<Agent[]>([]);

  const allAgents = [...AGENTS, ...customAgents];

  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 768);
    checkMobile();
    window.addEventListener('resize', checkMobile);
    
    addLog('info', 'AIShow 系统启动成功');
    addLog('info', `当前主题: ${THEMES[settings.appearance].name}`);
    
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  const currentTheme = THEMES[settings.appearance];

  const handleGenerate = async (customPrompt?: string, forceModel?: string, forceReferenceImages?: string[]) => {
    // VIP 校验
    if (!userProfile?.isVip && userProfile?.role !== 'admin') {
      addLog('warning', '核心生成功能仅限 VIP 会员使用');
      setView('settings');
      setActiveTab('vip');
      return;
    }

    // 物理锁：防止 React 异步状态导致的重复触发
    if (isGenerating || generationLock.current) {
      addLog('warning', '正在生成中，请勿重复点击');
      return;
    }
    generationLock.current = true;

    const finalPrompt = settings.useAgent 
      ? (customPrompt || selectedAgent.promptLogic(prompt))
      : (customPrompt || prompt);
    
    const currentImages = forceReferenceImages || uploadedImages;

    // 确定接口配置
    let apiConfig: ApiConfig;
    let strategy: Strategy;
    let serviceSettings: ServiceConfig;

    if (mode === 'image') {
      serviceSettings = settings.image;
      strategy = settings.image.strategy;
      apiConfig = strategy === 'global' ? settings.globalConfig : settings.image;
    } else if (mode === 'video') {
      serviceSettings = settings.video;
      strategy = settings.video.strategy;
      apiConfig = strategy === 'global' ? settings.globalConfig : settings.video;
    } else {
      serviceSettings = settings.llm;
      strategy = settings.llm.strategy;
      apiConfig = strategy === 'global' ? settings.globalConfig : settings.llm;
    }

    // 确定模型逻辑：如果选择了 'Custom'，则使用手动输入的模型名称
    let targetModel = forceModel || (selectedModel === 'Custom' ? serviceSettings.manualModel : selectedModel);
    if (!targetModel) targetModel = selectedModel; // 回退
    
    if (!finalPrompt && !customPrompt && currentImages.length === 0) {
      generationLock.current = false;
      return;
    }
    
    addLog('info', `准备生成 [${mode.toUpperCase()}]: 目标模型=${targetModel}, 接口地址=${apiConfig.baseUrl}`);
    
    setIsGenerating(true);

    try {
      const apiKey = apiConfig.apiKey || process.env.GEMINI_API_KEY || "";
      
      // 软件底层逻辑：判断是否使用自定义接口
      const isCustomEndpoint = apiConfig.baseUrl && 
                               apiConfig.baseUrl.trim() !== '' && 
                               !apiConfig.baseUrl.includes('generativelanguage.googleapis.com');

      if (isCustomEndpoint) {
        if (!apiKey) throw new Error("自定义接口模式下必须配置 API Key");
        
        const activeProvider = getActiveProvider(mode);
        addLog('info', `执行 API 调用 [${activeProvider}]: ${apiConfig.baseUrl}`);
        
        let endpoint = "";
        let body: any = {};

        if (activeProvider === 'GrsAI') {
          // --- Grsai 专用逻辑：完全独立 ---
          if (mode === 'image') {
            const isBanana = targetModel.toLowerCase().includes('banana');
            if (!isBanana) {
              // Gemini 图像模型在 GrsAI 通常走 chat 接口
              endpoint = `${apiConfig.baseUrl}/chat/completions`;
              body = {
                model: targetModel,
                messages: [{ role: "user", content: finalPrompt }],
                stream: false,
                imageSize: imageResolution.toUpperCase(),
                aspectRatio: aspectRatio === '默认' ? 'auto' : aspectRatio
              };
            } else {
              endpoint = `${apiConfig.baseUrl}/draw/nano-banana`;
              body = {
                model: targetModel,
                prompt: finalPrompt,
                aspectRatio: aspectRatio === '默认' ? 'auto' : aspectRatio,
                imageSize: imageResolution.toUpperCase(),
                urls: currentImages,
                shutProgress: true
              };
            }
          } else if (mode === 'video') {
            const isSora = targetModel.includes('sora');
            endpoint = isSora ? `${apiConfig.baseUrl}/video/sora-video` : `${apiConfig.baseUrl}/video/veo`;
            body = {
              model: targetModel,
              prompt: finalPrompt,
              [isSora ? 'url' : 'firstFrameUrl']: currentImages[0] || "",
              aspectRatio: aspectRatio === '默认' ? '16:9' : aspectRatio,
              resolution: videoResolution,
              duration: videoDuration,
              shutProgress: true
            };
          } else {
            endpoint = `${apiConfig.baseUrl}/chat/completions`;
            body = {
              model: targetModel,
              messages: [{ role: "user", content: finalPrompt }]
            };
          }
        } else {
          // --- 云雾 / 标准 OpenAI 逻辑 ---
          const isGeminiImage = (mode as string) === 'image' && (targetModel.toLowerCase().includes('gemini') || targetModel.toLowerCase().includes('banana'));
          
          if ((mode as string) === 'chat' || ((mode as string) === 'image' && (currentImages.length > 0 || isGeminiImage))) {
            // 云雾的 Gemini 图像模型通常也走 chat 接口，或者带图片的请求走 chat
            endpoint = `${apiConfig.baseUrl}/chat/completions`;
            const content: any[] = [{ type: "text", text: finalPrompt }];
            for (const imgBase64 of currentImages) {
              content.push({ type: "image_url", image_url: { url: imgBase64 } });
            }
            body = { 
              model: targetModel, 
              messages: [{ role: "user", content: currentImages.length > 0 ? content : finalPrompt }] 
            };
            if ((mode as string) === 'image') {
              body.size = imageResolution === '1k' ? '1024x1024' : (imageResolution === '2k' ? '2048x2048' : '4096x4096');
              body.imageSize = imageResolution.toUpperCase();
              body.aspect_ratio = aspectRatio === '默认' ? '1:1' : aspectRatio;
            }
          } else if ((mode as string) === 'image') {
            endpoint = `${apiConfig.baseUrl}/images/generations`;
            body = {
              model: targetModel,
              prompt: finalPrompt,
              size: imageResolution === '1k' ? '1024x1024' : (imageResolution === '2k' ? '2048x2048' : '4096x4096'),
              n: 1,
              response_format: 'url'
            };
          } else if ((mode as string) === 'video') {
            // 根据文档，云雾视频统一格式使用 /v1/video/create
            endpoint = `${apiConfig.baseUrl}/video/create`;
            body = {
              model: targetModel,
              prompt: finalPrompt,
              aspect_ratio: aspectRatio === '默认' ? '16:9' : aspectRatio,
              size: videoResolution === '720p' ? '720P' : '1080P',
              seconds: videoDuration.toString()
            };
            if (currentImages.length > 0) {
              body.images = currentImages;
            }
          }
        }

        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`
          },
          body: JSON.stringify(body)
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          throw new Error(`API 错误 (${response.status}): ${errorData.error?.message || errorData.msg || errorData.message || response.statusText}`);
        }

        const data = await response.json();
        
        // --- 异步任务轮询逻辑 ---
        // 检查是否返回了任务 ID (常见字段名: task_id, id, taskId)
        const taskId = data.task_id || data.id || data.taskId || (data.data && (data.data.task_id || data.data.id || data.data.taskId));
        const isAsyncTask = taskId && !data.url && !data.image_url && !data.video_url && !data.choices && !data.message;

        let finalData = data;

        if (isAsyncTask) {
          addLog('info', `检测到异步任务，任务ID: ${taskId}，开始轮询...`);
          
          // 确定轮询的 endpoint 和 method
          let pollEndpoint = '';
          let pollMethod = 'GET';
          let pollBody: any = undefined;

          if (activeProvider === 'Yunwu') {
            if ((mode as string) === 'image') {
              pollEndpoint = `${apiConfig.baseUrl}/draw/result`;
              pollMethod = 'POST';
              pollBody = { id: taskId, task_id: taskId };
            } else if ((mode as string) === 'video') {
              // 根据文档，视频轮询统一使用 GET /v1/video/query?id={taskId}
              pollEndpoint = `${apiConfig.baseUrl}/video/query?id=${taskId}`;
              pollMethod = 'GET';
              pollBody = undefined;
            }
          } else if (activeProvider === 'GrsAI') {
            pollEndpoint = `${apiConfig.baseUrl}/tasks/${taskId}`;
          } else {
             pollEndpoint = `${apiConfig.baseUrl}/tasks/${taskId}`;
          }

          let isComplete = false;
          let pollCount = 0;
          const maxPolls = 60; // 最大轮询次数 (例如 60 次 * 5秒 = 5分钟)

          while (!isComplete && pollCount < maxPolls) {
            await new Promise(resolve => setTimeout(resolve, 5000)); // 每 5 秒轮询一次
            pollCount++;
            
            try {
              const pollOptions: RequestInit = {
                method: pollMethod,
                headers: {
                  'Authorization': `Bearer ${apiKey}`,
                  'Content-Type': 'application/json'
                }
              };
              
              if (pollMethod === 'POST' && pollBody) {
                pollOptions.body = JSON.stringify(pollBody);
              }

              const pollResponse = await fetch(pollEndpoint, pollOptions);

              if (!pollResponse.ok) {
                 addLog('warning', `轮询请求失败 (${pollResponse.status})，继续尝试...`);
                 continue;
              }

              const pollData = await pollResponse.json();
              
              // 检查任务状态 (常见状态字段: status, state)
              const status = pollData.status || pollData.state || (pollData.data && (pollData.data.status || pollData.data.state));
              
              if (status === 'success' || status === 'completed' || status === 'succeeded' || status === 'FINISHED' || status === 'SUCCESS') {
                isComplete = true;
                finalData = pollData;
                addLog('success', `异步任务完成！`);
                // 云雾视频接口完成时，直接提取 video_url
                if (activeProvider === 'Yunwu' && (mode as string) === 'video' && pollData.video_url) {
                   finalData = { url: pollData.video_url, ...pollData };
                }
              } else if (status === 'failed' || status === 'error' || status === 'FAILED') {
                throw new Error(`异步任务执行失败: ${JSON.stringify(pollData)}`);
              } else {
                addLog('info', `任务进行中 (状态: ${status || '未知'})，已等待 ${pollCount * 5} 秒...`);
              }
            } catch (pollError: any) {
               if (pollError.message.includes('异步任务执行失败')) {
                 throw pollError;
               }
               addLog('warning', `轮询出错: ${pollError.message}，继续尝试...`);
            }
          }

          if (!isComplete) {
            throw new Error(`异步任务超时 (已等待 ${maxPolls * 5} 秒)`);
          }
        }
        // --- 异步任务轮询逻辑结束 ---

        // 深度递归寻找有效的 URL 或 Base64
        const findResultUrl = (obj: any, depth = 0): string => {
          if (!obj || depth > 10) return "";
          
          // 1. 如果是字符串，尝试提取
          if (typeof obj === 'string') {
            const trimmed = obj.trim();
            if (trimmed.startsWith('http')) return trimmed;
            if (trimmed.startsWith('data:image') || trimmed.startsWith('data:video')) return trimmed;
            
            // 尝试解析 JSON 字符串
            if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
              try {
                const parsed = JSON.parse(trimmed);
                const found = findResultUrl(parsed, depth + 1);
                if (found) return found;
              } catch (e) {}
            }
            
            // 尝试从 Markdown 提取: ![alt](url)
            const markdownMatch = trimmed.match(/!\[.*?\]\(([^)]+)\)/);
            if (markdownMatch) {
              const url = markdownMatch[1].trim();
              if (url.startsWith('http') || url.startsWith('data:')) return url;
            }

            // 尝试提取 img 标签
            const imgMatch = trimmed.match(/<img[^>]+src=["']([^"']+)["']/i);
            if (imgMatch) {
              const url = imgMatch[1].trim();
              if (url.startsWith('http') || url.startsWith('data:')) return url;
            }
            
            // 尝试直接提取 URL
            const urlMatch = trimmed.match(/(https?:\/\/[^\s"'\)\>\]]+)/);
            if (urlMatch) {
              let url = urlMatch[1];
              if (url.endsWith('.') || url.endsWith(',') || url.endsWith(')')) url = url.slice(0, -1);
              return url;
            }
            
            // 纯 Base64
            if (trimmed.length > 1000 && /^[A-Za-z0-9+/=]+$/.test(trimmed.substring(0, 100))) {
              return `data:image/png;base64,${trimmed}`;
            }
            
            return "";
          }

          if (typeof obj !== 'object') return "";
          
          // 2. 优先检查高概率包含 URL 的键 (直接是字符串)
          const priorityKeys = ['url', 'uri', 'link', 'src', 'href', 'image', 'image_url', 'video_url', 'asset_url', 'file', 'output', 'result', 'data', 'b64_json', 'base64', 'cover_image_url'];
          for (const key of priorityKeys) {
            const val = obj[key];
            if (typeof val === 'string') {
              // 特殊处理 base64
              if (['b64_json', 'base64'].includes(key) && val.length > 100 && !val.startsWith('http') && !val.startsWith('data:')) {
                return `data:image/png;base64,${val}`;
              }
              const found = findResultUrl(val, depth + 1);
              if (found) return found;
            }
          }
          
          // 3. 检查 OpenAI 风格的特定结构
          if (obj.message && obj.message.content) {
            const found = findResultUrl(obj.message.content, depth + 1);
            if (found) return found;
          }
          if (Array.isArray(obj.choices)) {
            for (const choice of obj.choices) {
              const found = findResultUrl(choice, depth + 1);
              if (found) return found;
            }
          }
          if (Array.isArray(obj.data)) {
            for (const item of obj.data) {
              const found = findResultUrl(item, depth + 1);
              if (found) return found;
            }
          }
          if (Array.isArray(obj.tool_calls)) {
            for (const call of obj.tool_calls) {
              if (call.function && call.function.arguments) {
                const found = findResultUrl(call.function.arguments, depth + 1);
                if (found) return found;
              }
            }
          }
          if (obj.inlineData && typeof obj.inlineData.data === 'string') {
            return `data:${obj.inlineData.mimeType || 'image/png'};base64,${obj.inlineData.data}`;
          }

          // 4. 递归遍历所有对象和数组属性
          for (const key in obj) {
            const val = obj[key];
            if (typeof val === 'object' && val !== null) {
              const found = findResultUrl(val, depth + 1);
              if (found) return found;
            }
          }
          
          // 5. 作为最后的手段，检查所有其他字符串属性
          for (const key in obj) {
            if (['prompt', 'original_prompt', 'text_prompt', 'logo', 'avatar', 'task_id', 'id', 'status', 'state'].includes(key.toLowerCase())) continue;
            const val = obj[key];
            if (typeof val === 'string') {
              const found = findResultUrl(val, depth + 1);
              if (found) return found;
            }
          }
          
          return "";
        };

        const resultUrl = findResultUrl(finalData);

        if ((mode as string) !== 'image' && (mode as string) !== 'video' && !resultUrl) {
          console.error("API Response Debug:", finalData);
          setDebugResponse(finalData);
          setShowDebugModal(true); // 自动弹出调试窗口
          
          const responseSnippet = JSON.stringify(finalData).substring(0, 300);
          addLog('error', `解析失败。接口未返回有效的链接。已自动弹窗显示原始数据。Provider: ${activeProvider}, Mode: ${mode}`, finalData);
          throw new Error(`接口未返回有效的链接。Provider: ${activeProvider}, Mode: ${mode}\nResponse: ${responseSnippet}...`);
        }

        if ((mode as string) === 'image' || (mode as string) === 'video') {
          const type = mode as any;
          const newCreation: Creation = {
            id: Math.random().toString(36).substr(2, 9),
            url: resultUrl,
            type,
            prompt: finalPrompt,
            timestamp: Date.now(),
            referenceImages: currentImages.length > 0 ? currentImages : undefined
          };
          setCreations(prev => [newCreation, ...prev]);
          setLastResult({ type, content: resultUrl });
          addLog('success', `${(mode as string) === 'image' ? '图像' : '视频'}生成成功: ${targetModel}`);
        }
        
        if ((mode as string) === 'chat') {
          const content = finalData.choices?.[0]?.message?.content || finalData.content || (typeof finalData === 'string' ? finalData : JSON.stringify(finalData));
          if (!resultUrl) setLastResult({ type: 'text', content });
          addLog('success', `对话返回: ${content?.substring(0, 100)}...`, finalData);
        }
      } else {
        // 官方 Gemini SDK 逻辑
        if (!apiKey) {
          throw new Error("未检测到 Google API Key，请在设置中配置。");
        }
        
        const ai = new GoogleGenAI({ apiKey });
        
        if (mode === 'image') {
          // 图像生成逻辑
          const parts: any[] = [{ text: finalPrompt }];
        
        // 如果有上传的图片，作为参考图
        for (const imgBase64 of currentImages) {
          const mimeType = imgBase64.split(';')[0].split(':')[1];
          const data = imgBase64.split(',')[1];
          parts.push({
            inlineData: {
              data,
              mimeType
            }
          });
        }

        const response = await ai.models.generateContent({
          model: targetModel, // 严格使用用户选择的模型
          contents: { parts },
          config: {
            imageConfig: {
              aspectRatio: aspectRatio as any || "1:1",
              imageSize: imageResolution.toUpperCase() as any || "1K"
            }
          }
        });

        let imageUrl = '';
        for (const part of response.candidates?.[0]?.content?.parts || []) {
          if (part.inlineData) {
            imageUrl = `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`;
            break;
          }
        }

        if (!imageUrl) {
          throw new Error("模型未返回有效的图像数据。");
        }

        const newCreation: Creation = {
          id: Math.random().toString(36).substr(2, 9),
          url: imageUrl,
          type: 'image',
          prompt: finalPrompt,
          timestamp: Date.now(),
          referenceImages: currentImages.length > 0 ? currentImages : undefined
        };
        setCreations(prev => [newCreation, ...prev]);
        setLastResult({ type: 'image', content: imageUrl });
        addLog('success', `图像生成成功: ID=${newCreation.id}`);

      } else if (mode === 'video') {
        // 视频生成逻辑 (Veo)
        let operation = await ai.models.generateVideos({
          model: targetModel, // 严格使用用户选择的模型
          prompt: finalPrompt,
          config: {
            numberOfVideos: 1,
            resolution: videoResolution as any || '720p',
            aspectRatio: aspectRatio as any || '16:9'
          }
        });

        addLog('info', `视频生成任务已提交，正在排队中...`);

        // 轮询
        while (!operation.done) {
          await new Promise(resolve => setTimeout(resolve, 5000));
          operation = await ai.operations.getVideosOperation({ operation });
        }

        const downloadLink = operation.response?.generatedVideos?.[0]?.video?.uri;
        if (!downloadLink) {
          throw new Error("视频生成失败或未返回下载链接。");
        }

        // 获取视频内容
        const videoResponse = await fetch(downloadLink, {
          method: 'GET',
          headers: {
            'x-goog-api-key': apiKey,
          },
        });
        const videoBlob = await videoResponse.blob();
        const videoUrl = URL.createObjectURL(videoBlob);

        const newCreation: Creation = {
          id: Math.random().toString(36).substr(2, 9),
          url: videoUrl,
          type: 'video',
          prompt: finalPrompt,
          timestamp: Date.now(),
          referenceImages: currentImages.length > 0 ? currentImages : undefined
        };
        setCreations(prev => [newCreation, ...prev]);
        setLastResult({ type: 'video', content: videoUrl });
        addLog('success', `视频生成成功: ID=${newCreation.id}`);
      }
    }

      if (!customPrompt) setPrompt('');
      setUploadedImages([]); 

    } catch (error: any) {
      console.error("Generation error:", error);
      addLog('error', `生成失败: ${error.message || "未知错误"}`);
    } finally {
      setIsGenerating(false);
      generationLock.current = false;
    }
  };

  // --- 通用组件 ---
  const GlassCard = ({ children, className = "" }: { children: React.ReactNode, className?: string }) => (
    <div className={`backdrop-blur-xl bg-white/5 border border-white/10 rounded-2xl overflow-hidden ${className}`}>
      {children}
    </div>
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files) {
      handleFiles(files);
    }
  };

  const handleFiles = (files: FileList) => {
    const maxFiles = mode === 'image' ? 12 : 9;
    const remaining = maxFiles - uploadedImages.length;
    const filesToProcess = Array.from(files).slice(0, remaining);

    filesToProcess.forEach(file => {
      if (!file.type.startsWith('image/')) {
        addLog('error', `文件 ${file.name} 不是图片类型`);
        return;
      }
      const reader = new FileReader();
      reader.onloadend = () => {
        setUploadedImages(prev => [...prev, reader.result as string]);
        addLog('info', `已上传图片: ${file.name}`);
      };
      reader.readAsDataURL(file);
    });
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDropUpload = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      handleFiles(files);
    }
  };

  const downloadImage = async (url: string, id: string) => {
    try {
      const response = await fetch(url);
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = `creation-${id}.${blob.type.split('/')[1] || 'png'}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(blobUrl);
    } catch (e) {
      addLog('error', '下载失败，请检查网络或跨域设置');
    }
  };

  const handleGalleryDragStart = (e: React.DragEvent<HTMLDivElement>, item: Creation) => {
    // Set the URL as text for simple dragging
    e.dataTransfer.setData('text/plain', item.url);
    // Set the image URL for apps that support it
    e.dataTransfer.setData('text/uri-list', item.url);
    
    // Optional: add a preview image while dragging
    const img = new Image();
    img.src = item.url;
    e.dataTransfer.setDragImage(img, 10, 10);
    
    addLog('info', `正在拖拽作品: ${item.id}`);
  };

  const handleTouchStart = (id: string) => {
    if (!isMobile) return;
    isLongPress.current = false;
    longPressTimer.current = setTimeout(() => {
      isLongPress.current = true;
      setActiveMenuId(id);
    }, 500);
  };

  const handleTouchEnd = () => {
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
  };

  const handleTouchMove = () => {
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
  };

  const handleItemClick = (item: Creation) => {
    if (isLongPress.current) {
      isLongPress.current = false;
      return;
    }
    if (item.type === 'image') setEnlargedImage(item.url);
  };

  // --- 设置页面渲染 ---
  const renderSettingsView = () => {
    const addCustomAgent = () => {
      if (!newAgent.name) return;
      const agent: Agent = {
        id: `custom-${Date.now()}`,
        name: newAgent.name,
        description: newAgent.description,
        usage: newAgent.usage,
        isCustom: true,
        promptLogic: (s) => `${newAgent.rules}, ${s}`
      };
      setCustomAgents([...customAgents, agent]);
      addLog('success', `添加自定义智能体: ${agent.name}`);
      setNewAgent({ name: '', description: '', usage: '', rules: '' });
    };

    return (
      <div className="flex h-full transition-colors duration-700" style={{ backgroundColor: currentTheme.bg, color: currentTheme.text }}>
        {/* 设置内容区 */}
        <main className="flex-1 p-4 md:p-12 w-full overflow-y-auto custom-scrollbar pb-24 md:pb-12" style={{ backgroundColor: currentTheme.bg, color: currentTheme.text }}>
          {activeTab === 'admin' && userProfile?.role === 'admin' && (
            <div className="space-y-12">
              <section>
                <div className="flex items-center justify-between mb-6">
                  <div className="flex items-center gap-2 font-bold" style={{ color: currentTheme.primary }}>
                    <Plus size={18} /> 生成激活码 (Generate Codes)
                  </div>
                  <div className="flex items-center gap-3 bg-white/5 p-1 rounded-xl border border-white/10">
                    <span className="text-[10px] opacity-40 ml-2 uppercase">批量数量:</span>
                    <input 
                      type="number" 
                      min="1" 
                      max="50"
                      value={batchCount}
                      onChange={(e) => setBatchCount(parseInt(e.target.value) || 1)}
                      className="w-12 bg-transparent text-center text-xs font-bold outline-none"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  {(['day', 'month', 'year', 'permanent'] as const).map(type => (
                    <div key={type} className="space-y-2">
                      <button 
                        disabled={isGeneratingCode}
                        onClick={() => handleGenerateCode(type)}
                        className="w-full p-4 rounded-2xl bg-white/5 border border-white/10 hover:border-primary/50 transition-all text-center group"
                      >
                        <div className="text-xs opacity-60 mb-1 uppercase tracking-wider">{type}</div>
                        <div className="font-bold group-hover:scale-105 transition-transform">单发{type === 'day' ? '日' : type === 'month' ? '月' : type === 'year' ? '年' : '永久'}卡</div>
                      </button>
                      <button 
                        disabled={isGeneratingCode}
                        onClick={() => handleGenerateBatch(type)}
                        className="w-full py-2 rounded-xl bg-primary/10 text-primary text-[10px] font-bold hover:bg-primary/20 transition-all border border-primary/20"
                        style={{ color: currentTheme.primary }}
                      >
                        批量生成 {batchCount} 个
                      </button>
                    </div>
                  ))}
                </div>
              </section>

              <section>
                <div className="flex items-center gap-2 mb-6 font-bold" style={{ color: currentTheme.primary }}>
                  <User size={18} /> 用户监控 (User Monitoring)
                </div>
                <div className="bg-white/5 border border-white/10 rounded-2xl overflow-hidden">
                  {/* 桌面端表格 - 使用 isMobile 彻底隔离 */}
                  {!isMobile ? (
                    <div className="max-h-[500px] overflow-auto custom-scrollbar">
                      <table className="w-full text-left text-sm min-w-[600px]">
                      <thead>
                        <tr className="border-b border-white/10 bg-white/5">
                          <th className="px-6 py-4 font-bold">用户名</th>
                          <th className="px-6 py-4 font-bold">邮箱</th>
                          <th className="px-6 py-4 font-bold">身份</th>
                          <th className="px-6 py-4 font-bold">VIP 到期时间</th>
                          <th className="px-6 py-4 font-bold">状态</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {adminUsers.map(u => {
                          const isExpired = u.vipUntil && u.vipUntil.toMillis() < Date.now();
                          return (
                            <tr key={u.uid} className="hover:bg-white/5 transition-colors">
                              <td className="px-6 py-4 font-medium">{u.username}</td>
                              <td className="px-6 py-4 opacity-60">{u.email}</td>
                              <td className="px-6 py-4">
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${u.role === 'admin' ? 'bg-purple-500/20 text-purple-500' : 'bg-blue-500/20 text-blue-500'}`}>
                                  {u.role === 'admin' ? '管理员' : '普通用户'}
                                </span>
                              </td>
                              <td className="px-6 py-4 text-xs opacity-60">
                                <input 
                                  type="date" 
                                  defaultValue={u.vipUntil?.toDate().toISOString().split('T')[0]}
                                  onChange={async (e) => {
                                    if (e.target.value) {
                                      try {
                                        await updateUserVipUntil(u.uid, new Date(e.target.value));
                                        addLog('success', `已更新用户 ${u.username} 的到期时间`);
                                        const updatedUsers = await getAllUsers();
                                        setAdminUsers(updatedUsers);
                                      } catch (err: any) {
                                        addLog('error', `更新失败: ${err.message}`);
                                      }
                                    }
                                  }}
                                  className="bg-white/5 border border-white/10 rounded px-2 py-1 outline-none focus:border-primary transition-colors"
                                />
                              </td>
                              <td className="px-6 py-4">
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${isExpired ? 'bg-red-500/20 text-red-500' : 'bg-green-500/20 text-green-500'}`}>
                                  {isExpired ? '已过期' : '会员中'}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  ) : (
                    /* 手机端卡片列表 */
                    <div className="divide-y divide-white/5">
                    {adminUsers.map(u => {
                      const isExpired = u.vipUntil && u.vipUntil.toMillis() < Date.now();
                      return (
                        <div key={u.uid} className="p-4 space-y-3">
                          <div className="flex justify-between items-start">
                            <div>
                              <div className="font-bold text-base">{u.username}</div>
                              <div className="text-xs opacity-40">{u.email}</div>
                            </div>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${u.role === 'admin' ? 'bg-purple-500/20 text-purple-500' : 'bg-blue-500/20 text-blue-500'}`}>
                              {u.role === 'admin' ? '管理员' : '普通用户'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-xs">
                            <div className="opacity-40 uppercase tracking-tighter">VIP 到期</div>
                            <input 
                              type="date" 
                              defaultValue={u.vipUntil?.toDate().toISOString().split('T')[0]}
                              onChange={async (e) => {
                                if (e.target.value) {
                                  try {
                                    await updateUserVipUntil(u.uid, new Date(e.target.value));
                                    addLog('success', `已更新用户 ${u.username} 的到期时间`);
                                    const updatedUsers = await getAllUsers();
                                    setAdminUsers(updatedUsers);
                                  } catch (err: any) {
                                    addLog('error', `更新失败: ${err.message}`);
                                  }
                                }
                              }}
                              className="bg-white/5 border border-white/10 rounded px-2 py-1 outline-none focus:border-primary transition-colors"
                            />
                          </div>
                          <div className="flex items-center justify-between">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${isExpired ? 'bg-red-500/20 text-red-500' : 'bg-green-500/20 text-green-500'}`}>
                              {isExpired ? '已过期' : '会员中'}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  )}
                </div>
              </section>

              <section>
                <div className="flex items-center justify-between mb-6">
                  <div className="flex items-center gap-2 font-bold" style={{ color: currentTheme.primary }}>
                    <Library size={18} /> 激活码列表 (Code List)
                  </div>
                  {selectedCodes.length > 0 && (
                    <div className="flex items-center gap-2">
                      <button 
                        onClick={async () => {
                          if (confirm(`确定要禁用选中的 ${selectedCodes.length} 个激活码吗？`)) {
                            try {
                              await batchToggleActivationCodesStatus(selectedCodes, true);
                              addLog('success', `已禁用 ${selectedCodes.length} 个激活码`);
                              setSelectedCodes([]);
                              const codes = await getAllActivationCodes();
                              setAdminCodes(codes);
                            } catch (err: any) {
                              addLog('error', `操作失败: ${err.message}`);
                            }
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-yellow-500/10 text-yellow-500 text-[10px] font-bold border border-yellow-500/20 hover:bg-yellow-500/20 transition-all"
                      >
                        批量禁用
                      </button>
                      <button 
                        onClick={async () => {
                          if (confirm(`确定要删除选中的 ${selectedCodes.length} 个激活码吗？`)) {
                            try {
                              await batchDeleteActivationCodes(selectedCodes);
                              addLog('success', `已删除 ${selectedCodes.length} 个激活码`);
                              setSelectedCodes([]);
                              const codes = await getAllActivationCodes();
                              setAdminCodes(codes);
                            } catch (err: any) {
                              addLog('error', `操作失败: ${err.message}`);
                            }
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-red-500/10 text-red-500 text-[10px] font-bold border border-red-500/20 hover:bg-red-500/20 transition-all"
                      >
                        批量删除
                      </button>
                    </div>
                  )}
                </div>
                <div className="bg-white/5 border border-white/10 rounded-2xl overflow-hidden">
                  {/* 桌面端表格 - 使用 isMobile 彻底隔离 */}
                  {!isMobile ? (
                    <div className="max-h-[400px] overflow-auto custom-scrollbar">
                      <table className="w-full text-left text-sm min-w-[700px]">
                        <thead className="sticky top-0 z-10">
                          <tr className="border-b border-white/10 bg-[#161618]">
                            <th className="px-6 py-4 font-bold w-10">
                              <input 
                                type="checkbox" 
                                checked={selectedCodes.length === adminCodes.length && adminCodes.length > 0}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSelectedCodes(adminCodes.map(c => c.code));
                                  } else {
                                    setSelectedCodes([]);
                                  }
                                }}
                                className="rounded border-white/10 bg-white/5"
                              />
                            </th>
                            <th className="px-6 py-4 font-bold">激活码</th>
                            <th className="px-6 py-4 font-bold">类型</th>
                            <th className="px-6 py-4 font-bold">状态</th>
                            <th className="px-6 py-4 font-bold">使用者</th>
                            <th className="px-6 py-4 font-bold">操作</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5">
                          {adminCodes.sort((a, b) => b.createdAt.toMillis() - a.createdAt.toMillis()).map(code => (
                            <tr key={code.code} className={`hover:bg-white/5 transition-colors ${selectedCodes.includes(code.code) ? 'bg-primary/5' : ''}`}>
                              <td className="px-6 py-4">
                                <input 
                                  type="checkbox" 
                                  checked={selectedCodes.includes(code.code)}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setSelectedCodes([...selectedCodes, code.code]);
                                    } else {
                                      setSelectedCodes(selectedCodes.filter(c => c !== code.code));
                                    }
                                  }}
                                  className="rounded border-white/10 bg-white/5"
                                />
                              </td>
                              <td className="px-6 py-4 font-mono text-primary" style={{ color: currentTheme.primary }}>{code.code}</td>
                              <td className="px-6 py-4 opacity-60 uppercase">{code.type}</td>
                              <td className="px-6 py-4">
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${code.isUsed ? 'bg-red-500/20 text-red-500' : 'bg-green-500/20 text-green-500'}`}>
                                  {code.isUsed ? '已使用/禁用' : '未使用'}
                                </span>
                              </td>
                              <td className="px-6 py-4 text-xs opacity-40">{code.usedBy || '-'}</td>
                              <td className="px-6 py-4">
                                <div className="flex items-center gap-2">
                                  <button 
                                    onClick={async () => {
                                      try {
                                        await toggleActivationCodeStatus(code.code, !code.isUsed);
                                        addLog('success', `${code.isUsed ? '已恢复' : '已禁用'}激活码 ${code.code}`);
                                        const codes = await getAllActivationCodes();
                                        setAdminCodes(codes);
                                      } catch (err: any) {
                                        addLog('error', `操作失败: ${err.message}`);
                                      }
                                    }}
                                    className={`p-1.5 rounded-lg transition-all ${code.isUsed ? 'text-green-500 hover:bg-green-500/10' : 'text-yellow-500 hover:bg-yellow-500/10'}`}
                                    title={code.isUsed ? '恢复' : '禁用'}
                                  >
                                    {code.isUsed ? <RefreshCw size={14} /> : <X size={14} />}
                                  </button>
                                  <button 
                                    onClick={async () => {
                                      if (confirm(`确定要删除激活码 ${code.code} 吗？`)) {
                                        try {
                                          await deleteActivationCode(code.code);
                                          addLog('success', `已删除激活码 ${code.code}`);
                                          const codes = await getAllActivationCodes();
                                          setAdminCodes(codes);
                                        } catch (err: any) {
                                          addLog('error', `删除失败: ${err.message}`);
                                        }
                                      }
                                    }}
                                    className="p-1.5 rounded-lg text-red-500 hover:bg-red-500/10 transition-all"
                                    title="删除"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    /* 手机端卡片列表 */
                    <div className="divide-y divide-white/5 max-h-[500px] overflow-auto custom-scrollbar">
                      {adminCodes.sort((a, b) => b.createdAt.toMillis() - a.createdAt.toMillis()).map(code => (
                        <div key={code.code} className="p-4 space-y-3">
                          <div className="flex justify-between items-start">
                            <div className="flex items-center gap-3">
                              <input 
                                type="checkbox" 
                                checked={selectedCodes.includes(code.code)}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSelectedCodes([...selectedCodes, code.code]);
                                  } else {
                                    setSelectedCodes(selectedCodes.filter(c => c !== code.code));
                                  }
                                }}
                                className="rounded border-white/10 bg-white/5"
                              />
                              <div className="font-mono text-xs font-bold text-primary" style={{ color: currentTheme.primary }}>{code.code}</div>
                            </div>
                            <span className="px-2 py-0.5 rounded-full bg-white/5 text-[10px] font-bold uppercase opacity-60">
                              {code.type}
                            </span>
                          </div>
                          <div className="flex justify-between items-center">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${code.isUsed ? 'bg-red-500/20 text-red-500' : 'bg-green-500/20 text-green-500'}`}>
                              {code.isUsed ? '已使用/禁用' : '未使用'}
                            </span>
                            {code.usedBy && (
                              <div className="text-[10px] opacity-40">使用者: {code.usedBy}</div>
                            )}
                          </div>
                          <div className="flex justify-end pt-2 border-t border-white/5">
                            <button 
                              onClick={async () => {
                                if (confirm('确定要删除此激活码吗？')) {
                                  try {
                                    await deleteActivationCode(code.code);
                                    addLog('success', `已删除激活码: ${code.code}`);
                                    const codes = await getAllActivationCodes();
                                    setAdminCodes(codes);
                                  } catch (err: any) {
                                    addLog('error', `删除失败: ${err.message}`);
                                  }
                                }
                              }}
                              className="px-3 py-1 rounded-lg bg-red-500/10 text-red-500 text-[10px] font-bold"
                            >
                              删除
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            </div>
          )}

          {activeTab === 'system' && (
            <div className="space-y-12">
              {/* 个人中心 (移植自原 VIP 模块) */}
              <section>
                <div className="flex items-center gap-2 mb-6 font-bold" style={{ color: currentTheme.primary }}>
                  <User size={18} /> 个人中心 (Profile)
                </div>
                <div className="bg-white/5 border border-white/10 rounded-2xl p-6">
                  {user ? (
                    <div className="flex flex-col md:flex-row items-center md:items-center justify-between gap-6">
                      <div className="flex flex-col md:flex-row items-center gap-4 w-full md:w-auto text-center md:text-left">
                        <div className="relative group shrink-0">
                          <div className="w-16 h-16 md:w-14 md:h-14 rounded-full bg-primary/20 flex items-center justify-center overflow-hidden border border-white/10">
                            {(userProfile?.photoURL || user.photoURL) ? (
                              <img src={userProfile?.photoURL || user.photoURL || ''} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                            ) : (
                              <User size={32} />
                            )}
                          </div>
                          <button 
                            onClick={() => avatarInputRef.current?.click()}
                            className="absolute inset-0 bg-black/60 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                          >
                            <Camera size={16} className="text-white" />
                          </button>
                          <input 
                            type="file" 
                            ref={avatarInputRef}
                            onChange={handleAvatarChange}
                            className="hidden" 
                            accept="image/*"
                          />
                        </div>
                        <div className="min-w-0 w-full md:w-auto">
                          <div className="text-xl md:text-lg font-black tracking-tight truncate">{userProfile?.username || user.displayName || '未命名用户'}</div>
                          <div className="text-xs opacity-50 font-mono truncate">{user.email}</div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between md:justify-end w-full md:w-auto gap-6 border-t md:border-t-0 border-white/5 pt-6 md:pt-0">
                        <div className="text-left md:text-right flex-1 md:flex-none">
                          <div className="text-[10px] uppercase tracking-widest opacity-40 mb-1 font-bold">会员状态</div>
                          <div className={`text-sm font-black ${userProfile?.isVip ? 'text-primary' : 'text-zinc-500'}`} style={userProfile?.isVip ? { color: currentTheme.primary } : {}}>
                            {userProfile?.isVip ? (
                              userProfile.vipUntil?.toDate().getFullYear() > 2090 ? '永久会员' : `有效期至: ${userProfile.vipUntil?.toDate().toLocaleDateString()}`
                            ) : '未激活'}
                          </div>
                        </div>
                        <div className="h-8 w-px bg-white/5 hidden md:block" />
                        <button 
                          onClick={() => logout()}
                          className="px-6 py-2 md:px-4 md:py-2 rounded-xl bg-red-500/10 text-red-500 hover:bg-red-500/20 transition-colors text-xs font-bold uppercase tracking-wider"
                        >
                          退出登录
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="text-center py-8">
                      <p className="opacity-60">您尚未登录</p>
                    </div>
                  )}
                </div>
              </section>

              {/* 个性化主题 */}
              <section>
                <div className="flex items-center gap-2 mb-6 font-bold" style={{ color: currentTheme.primary }}>
                  <Palette size={18} /> 个性化主题 (Appearance)
                </div>
                <div className="grid grid-cols-5 gap-4">
                  {(Object.keys(THEMES) as ThemeStyle[]).map(t => (
                    <button 
                      key={t}
                      onClick={() => {
                        setTempSettings({...tempSettings, appearance: t});
                        addLog('info', `预览主题: ${THEMES[t].name}`);
                      }}
                      className={`group relative p-1 rounded-xl border-2 transition-all ${tempSettings.appearance === t ? 'border-primary' : 'border-transparent hover:border-white/20'}`}
                      style={{ borderColor: tempSettings.appearance === t ? currentTheme.primary : 'transparent' }}
                    >
                      <div className="aspect-[4/3] rounded-lg overflow-hidden flex flex-col border border-white/5" style={{ backgroundColor: THEMES[t].bg }}>
                        <div className="flex-1 flex items-center justify-center">
                           <div className="w-6 h-6 md:w-4 md:h-4 rounded-full shadow-lg" style={{ background: THEMES[t].primaryGradient || THEMES[t].primary }}></div>
                        </div>
                        <div className="hidden md:block p-2 text-[10px] text-center" style={{ backgroundColor: THEMES[t].card, color: THEMES[t].text }}>
                          {THEMES[t].name.split(' (')[0]}
                        </div>
                      </div>
                      {tempSettings.appearance === t && (
                        <div className="absolute top-2 right-2 w-4 h-4 rounded-full flex items-center justify-center shadow-lg" style={{ backgroundColor: currentTheme.primary }}>
                          <Check size={10} style={{ color: currentTheme.bg }} />
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              </section>

              {/* 文件存储 */}
              <section>
                <div className="flex items-center gap-2 mb-6 font-bold" style={{ color: currentTheme.primary }}>
                  <FolderOpen size={18} /> 系统存储 (Storage)
                </div>
                {isMobile ? (
                  <div className="space-y-4">
                    <div className="bg-white/5 border border-white/10 rounded-lg p-4 text-sm opacity-80">
                      手机端下载将默认保存至手机相册或系统默认下载目录，无需手动更改。
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <label className="block text-xs font-medium opacity-60">输出目录 (Output Directory)</label>
                    <div className="flex gap-3">
                      <input 
                        type="text"
                        value={tempSettings.outputDirectory}
                        onChange={(e) => setTempSettings({...tempSettings, outputDirectory: e.target.value})}
                        className="flex-1 bg-black/20 border border-white/10 rounded-lg p-3 text-sm outline-none focus:border-primary/50"
                        style={{ backgroundColor: currentTheme.card, color: currentTheme.text }}
                      />
                      <button className="px-6 bg-white/5 rounded-lg hover:bg-white/10 transition-colors text-sm font-bold border border-white/5">更改目录</button>
                      <button className="px-6 bg-white/5 rounded-lg hover:bg-white/10 transition-colors text-sm font-bold border border-white/5">打开文件夹</button>
                    </div>
                    <p className="text-[10px] opacity-40">生成的图片和视频将自动保存到此文件夹。留空则使用默认的 output 目录。</p>
                  </div>
                )}
              </section>

              {/* 全局设置 */}
              <section>
                <div className="flex items-center gap-2 mb-6 font-bold" style={{ color: currentTheme.primary }}>
                  <Zap size={18} /> 全局设置 (Global Settings)
                </div>
                <div className="grid grid-cols-2 gap-4 mb-6">
                  {(['GrsAI', 'Yunwu'] as const).map(p => (
                    <button 
                      key={p}
                      onClick={() => {
                        setTempSettings({
                          ...tempSettings, 
                          globalProvider: p,
                          globalConfig: { ...tempSettings.globalConfig, baseUrl: PROVIDER_URLS[p] }
                        });
                      }}
                      className={`p-4 rounded-xl border-2 transition-all text-center ${tempSettings.globalProvider === p ? 'border-primary bg-primary/5' : 'border-white/5 bg-black/20 hover:border-white/10'}`}
                      style={{ 
                        borderColor: tempSettings.globalProvider === p ? currentTheme.primary : 'rgba(255,255,255,0.05)',
                        backgroundColor: tempSettings.globalProvider === p ? `${currentTheme.primary}10` : 'rgba(0,0,0,0.2)'
                      }}
                    >
                      <div className="font-bold mb-1 text-xs" style={{ color: tempSettings.globalProvider === p ? currentTheme.primary : 'inherit' }}>
                        {p === 'GrsAI' ? 'GrsAI' : '云雾'}
                      </div>
                      <div className="text-[9px] opacity-50">
                        {p === 'GrsAI' ? 'Nano/Veo' : 'GPT5/Hailuo'}
                      </div>
                    </button>
                  ))}
                </div>
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium opacity-60 mb-2">全局 API 密钥 (Global API Key)</label>
                    <input 
                      type="password"
                      value={tempSettings.globalConfig.apiKey}
                      onChange={(e) => setTempSettings({...tempSettings, globalConfig: { ...tempSettings.globalConfig, apiKey: e.target.value }})}
                      className="w-full bg-black/20 border border-white/10 rounded-lg p-3 text-sm outline-none focus:border-primary/50"
                      style={{ backgroundColor: currentTheme.card, color: currentTheme.text }}
                      placeholder="••••••••••••••••••••••••••••••••"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium opacity-60 mb-2">全局接口地址 (Global Base URL)</label>
                    <input 
                      type="text"
                      value={tempSettings.globalConfig.baseUrl}
                      onChange={(e) => setTempSettings({...tempSettings, globalConfig: { ...tempSettings.globalConfig, baseUrl: e.target.value }})}
                      className="w-full bg-black/20 border border-white/10 rounded-lg p-3 text-sm outline-none focus:border-primary/50"
                      style={{ backgroundColor: currentTheme.card, color: currentTheme.text }}
                    />
                    <div className="mt-2 flex gap-2">
                       {Object.entries(PROVIDER_URLS).filter(([name]) => name === 'GrsAI' || name === 'Yunwu').map(([name, url]) => (
                         <button 
                           key={name}
                           onClick={() => setTempSettings({...tempSettings, globalConfig: { ...tempSettings.globalConfig, baseUrl: url }})}
                           className="text-[10px] px-2 py-1 bg-white/5 rounded hover:bg-white/10 transition-colors"
                         >
                           {name} 接口
                         </button>
                       ))}
                    </div>
                  </div>
                </div>
              </section>

              {/* 分模块配置 */}
              <section>
                <div className="flex items-center gap-2 mb-6 font-bold" style={{ color: currentTheme.primary }}>
                  <Compass size={18} /> 分模块配置 (Service Overrides)
                </div>
                
                <div className="space-y-8">
                  {/* LLM */}
                  <div className="p-6 border border-white/5 rounded-2xl space-y-6" style={{ backgroundColor: currentTheme.card, backdropFilter: settings.appearance === 'glacial' ? 'blur(10px)' : 'none' }}>
                    <div className="flex items-center gap-2 text-sm font-bold" style={{ color: currentTheme.primary }}>
                      <Plus size={16} /> 大语言模型 (Chat/LLM)
                    </div>
                    <div className="flex gap-4">
                      <div className="flex-1 space-y-4">
                        <div className="flex items-center gap-4">
                          <span className="text-xs opacity-60">API 策略 (Strategy):</span>
                          <div className="flex bg-black/20 p-1 rounded-lg">
                            <button 
                              onClick={() => setTempSettings({...tempSettings, llm: { ...tempSettings.llm, strategy: 'global' }})}
                              className={`px-4 py-1.5 text-xs rounded-md transition-all ${tempSettings.llm.strategy === 'global' ? 'font-bold' : 'opacity-40 hover:opacity-100'}`}
                              style={tempSettings.llm.strategy === 'global' ? { backgroundColor: currentTheme.primary, color: currentTheme.bg } : {}}
                            >
                              跟随全局
                            </button>
                            <button 
                              onClick={() => setTempSettings({...tempSettings, llm: { ...tempSettings.llm, strategy: 'custom' }})}
                              className={`px-4 py-1.5 text-xs rounded-md transition-all ${tempSettings.llm.strategy === 'custom' ? 'font-bold' : 'opacity-40 hover:opacity-100'}`}
                              style={tempSettings.llm.strategy === 'custom' ? { backgroundColor: currentTheme.primary, color: currentTheme.bg } : {}}
                            >
                              自定义
                            </button>
                          </div>
                        </div>
                        <div className="grid grid-cols-3 gap-4">
                          <div>
                            <label className="block text-[10px] opacity-40 mb-1">供应商 (Provider)</label>
                            <select 
                              disabled={tempSettings.llm.strategy === 'global'}
                              value={tempSettings.llm.provider || getActiveProvider('llm')}
                              onChange={(e) => setTempSettings({...tempSettings, llm: { ...tempSettings.llm, provider: e.target.value as any }})}
                              className="w-full bg-black/20 border border-white/10 rounded-lg p-2.5 text-xs outline-none focus:border-primary/50 disabled:opacity-30"
                              style={{ backgroundColor: currentTheme.bg, color: currentTheme.text }}
                            >
                              {Object.keys(PROVIDER_MODELS).map(p => (
                                <option key={p} value={p}>{p}</option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10px] opacity-40 mb-1">自定义 API 密钥</label>
                            <input 
                              type="password"
                              disabled={tempSettings.llm.strategy === 'global'}
                              value={tempSettings.llm.apiKey}
                              onChange={(e) => setTempSettings({...tempSettings, llm: { ...tempSettings.llm, apiKey: e.target.value }})}
                              className="w-full bg-black/20 border border-white/10 rounded-lg p-2.5 text-xs outline-none focus:border-primary/50 disabled:opacity-30"
                              style={{ backgroundColor: currentTheme.bg, color: currentTheme.text }}
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] opacity-40 mb-1">自定义接口地址</label>
                            <input 
                              type="text"
                              disabled={tempSettings.llm.strategy === 'global'}
                              value={tempSettings.llm.baseUrl}
                              onChange={(e) => setTempSettings({...tempSettings, llm: { ...tempSettings.llm, baseUrl: e.target.value }})}
                              className="w-full bg-black/20 border border-white/10 rounded-lg p-2.5 text-xs outline-none focus:border-primary/50 disabled:opacity-30"
                              style={{ backgroundColor: currentTheme.bg, color: currentTheme.text }}
                            />
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <label className="block text-[10px] opacity-40 mb-1">默认对话模型</label>
                            <select 
                              value={tempSettings.llm.model}
                              onChange={(e) => setTempSettings({...tempSettings, llm: { ...tempSettings.llm, model: e.target.value }})}
                              className={`w-full bg-black/20 border rounded-lg p-2.5 text-xs outline-none transition-all ${tempSettings.llm.model === 'Custom' ? 'border-primary shadow-[0_0_10px_rgba(var(--primary-rgb),0.3)]' : 'border-white/10 focus:border-primary/50'}`}
                              style={{ backgroundColor: currentTheme.bg, color: currentTheme.text, borderColor: tempSettings.llm.model === 'Custom' ? currentTheme.primary : undefined }}
                            >
                              {getAvailableModels('llm').map(m => (
                                <option key={m} value={m}>{MODEL_DISPLAY_NAMES[m] || m}</option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className={`block text-[10px] mb-1 transition-all ${tempSettings.llm.model === 'Custom' ? 'text-primary font-bold opacity-100' : 'opacity-40'}`} style={{ color: tempSettings.llm.model === 'Custom' ? currentTheme.primary : undefined }}>
                              手动输入模型名称 {tempSettings.llm.model === 'Custom' && '(必填)'}
                            </label>
                            <input 
                              type="text"
                              value={tempSettings.llm.manualModel}
                              onChange={(e) => setTempSettings({...tempSettings, llm: { ...tempSettings.llm, manualModel: e.target.value }})}
                              className={`w-full bg-black/20 border rounded-lg p-2.5 text-xs outline-none transition-all ${tempSettings.llm.model === 'Custom' ? 'border-primary ring-1 ring-primary/20' : 'border-white/10 focus:border-primary/50'}`}
                              style={{ backgroundColor: currentTheme.bg, color: currentTheme.text, borderColor: tempSettings.llm.model === 'Custom' ? currentTheme.primary : undefined }}
                              placeholder="例如: gpt-4-turbo"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Image */}
                  <div className="p-6 border border-white/5 rounded-2xl space-y-6" style={{ backgroundColor: currentTheme.card, backdropFilter: settings.appearance === 'glacial' ? 'blur(10px)' : 'none' }}>
                    <div className="flex items-center gap-2 text-sm font-bold" style={{ color: currentTheme.primary }}>
                      <Plus size={16} /> 绘图服务 (Image)
                    </div>
                    <div className="flex-1 space-y-4">
                      <div className="flex items-center gap-4">
                        <span className="text-xs opacity-60">API 策略 (Strategy):</span>
                        <div className="flex bg-black/20 p-1 rounded-lg">
                          <button 
                            onClick={() => setTempSettings({...tempSettings, image: { ...tempSettings.image, strategy: 'global' }})}
                            className={`px-4 py-1.5 text-xs rounded-md transition-all ${tempSettings.image.strategy === 'global' ? 'font-bold' : 'opacity-40 hover:opacity-100'}`}
                            style={tempSettings.image.strategy === 'global' ? { backgroundColor: currentTheme.primary, color: currentTheme.bg } : {}}
                          >
                            跟随全局
                          </button>
                          <button 
                            onClick={() => setTempSettings({...tempSettings, image: { ...tempSettings.image, strategy: 'custom' }})}
                            className={`px-4 py-1.5 text-xs rounded-md transition-all ${tempSettings.image.strategy === 'custom' ? 'font-bold' : 'opacity-40 hover:opacity-100'}`}
                            style={tempSettings.image.strategy === 'custom' ? { backgroundColor: currentTheme.primary, color: currentTheme.bg } : {}}
                          >
                            自定义
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-4">
                        <div>
                          <label className="block text-[10px] opacity-40 mb-1">供应商 (Provider)</label>
                          <select 
                            disabled={tempSettings.image.strategy === 'global'}
                            value={tempSettings.image.provider || getActiveProvider('image')}
                            onChange={(e) => setTempSettings({...tempSettings, image: { ...tempSettings.image, provider: e.target.value as any }})}
                            className="w-full bg-black/20 border border-white/10 rounded-lg p-2.5 text-xs outline-none focus:border-primary/50 disabled:opacity-30"
                            style={{ backgroundColor: currentTheme.bg, color: currentTheme.text }}
                          >
                            {Object.keys(PROVIDER_MODELS).map(p => (
                              <option key={p} value={p}>{p}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] opacity-40 mb-1">自定义 API 密钥</label>
                          <input 
                            type="password"
                            disabled={tempSettings.image.strategy === 'global'}
                            value={tempSettings.image.apiKey}
                            onChange={(e) => setTempSettings({...tempSettings, image: { ...tempSettings.image, apiKey: e.target.value }})}
                            className="w-full bg-black/20 border border-white/10 rounded-lg p-2.5 text-xs outline-none focus:border-primary/50 disabled:opacity-30"
                            style={{ backgroundColor: currentTheme.bg, color: currentTheme.text }}
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] opacity-40 mb-1">自定义接口地址</label>
                          <input 
                            type="text"
                            disabled={tempSettings.image.strategy === 'global'}
                            value={tempSettings.image.baseUrl}
                            onChange={(e) => setTempSettings({...tempSettings, image: { ...tempSettings.image, baseUrl: e.target.value }})}
                            className="w-full bg-black/20 border border-white/10 rounded-lg p-2.5 text-xs outline-none focus:border-primary/50 disabled:opacity-30"
                            style={{ backgroundColor: currentTheme.bg, color: currentTheme.text }}
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="block text-[10px] opacity-40 mb-1">默认绘图模型</label>
                          <select 
                            value={tempSettings.image.model}
                            onChange={(e) => setTempSettings({...tempSettings, image: { ...tempSettings.image, model: e.target.value }})}
                            className={`w-full bg-black/20 border rounded-lg p-2.5 text-xs outline-none transition-all ${tempSettings.image.model === 'Custom' ? 'border-primary shadow-[0_0_10px_rgba(var(--primary-rgb),0.3)]' : 'border-white/10 focus:border-primary/50'}`}
                            style={{ backgroundColor: currentTheme.bg, color: currentTheme.text, borderColor: tempSettings.image.model === 'Custom' ? currentTheme.primary : undefined }}
                          >
                            {getAvailableModels('image').map(m => (
                              <option key={m} value={m}>{MODEL_DISPLAY_NAMES[m] || m}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className={`block text-[10px] mb-1 transition-all ${tempSettings.image.model === 'Custom' ? 'text-primary font-bold opacity-100' : 'opacity-40'}`} style={{ color: tempSettings.image.model === 'Custom' ? currentTheme.primary : undefined }}>
                            手动输入模型名称 {tempSettings.image.model === 'Custom' && '(必填)'}
                          </label>
                          <input 
                            type="text"
                            value={tempSettings.image.manualModel}
                            onChange={(e) => setTempSettings({...tempSettings, image: { ...tempSettings.image, manualModel: e.target.value }})}
                            className={`w-full bg-black/20 border rounded-lg p-2.5 text-xs outline-none transition-all ${tempSettings.image.model === 'Custom' ? 'border-primary ring-1 ring-primary/20' : 'border-white/10 focus:border-primary/50'}`}
                            style={{ backgroundColor: currentTheme.bg, color: currentTheme.text, borderColor: tempSettings.image.model === 'Custom' ? currentTheme.primary : undefined }}
                            placeholder="例如: flux-pro"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Video */}
                  <div className="p-6 border border-white/5 rounded-2xl space-y-6" style={{ backgroundColor: currentTheme.card, backdropFilter: settings.appearance === 'glacial' ? 'blur(10px)' : 'none' }}>
                    <div className="flex items-center gap-2 text-sm font-bold" style={{ color: currentTheme.primary }}>
                      <Plus size={16} /> 视频服务 (Video)
                    </div>
                    <div className="flex-1 space-y-4">
                      <div className="flex items-center gap-4">
                        <span className="text-xs opacity-60">API 策略 (Strategy):</span>
                        <div className="flex bg-black/20 p-1 rounded-lg">
                          <button 
                            onClick={() => setTempSettings({...tempSettings, video: { ...tempSettings.video, strategy: 'global' }})}
                            className={`px-4 py-1.5 text-xs rounded-md transition-all ${tempSettings.video.strategy === 'global' ? 'font-bold' : 'opacity-40 hover:opacity-100'}`}
                            style={tempSettings.video.strategy === 'global' ? { backgroundColor: currentTheme.primary, color: currentTheme.bg } : {}}
                          >
                            跟随全局
                          </button>
                          <button 
                            onClick={() => setTempSettings({...tempSettings, video: { ...tempSettings.video, strategy: 'custom' }})}
                            className={`px-4 py-1.5 text-xs rounded-md transition-all ${tempSettings.video.strategy === 'custom' ? 'font-bold' : 'opacity-40 hover:opacity-100'}`}
                            style={tempSettings.video.strategy === 'custom' ? { backgroundColor: currentTheme.primary, color: currentTheme.bg } : {}}
                          >
                            自定义
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-4">
                        <div>
                          <label className="block text-[10px] opacity-40 mb-1">供应商 (Provider)</label>
                          <select 
                            disabled={tempSettings.video.strategy === 'global'}
                            value={tempSettings.video.provider || getActiveProvider('video')}
                            onChange={(e) => setTempSettings({...tempSettings, video: { ...tempSettings.video, provider: e.target.value as any }})}
                            className="w-full bg-black/20 border border-white/10 rounded-lg p-2.5 text-xs outline-none focus:border-primary/50 disabled:opacity-30"
                            style={{ backgroundColor: currentTheme.bg, color: currentTheme.text }}
                          >
                            {Object.keys(PROVIDER_MODELS).map(p => (
                              <option key={p} value={p}>{p}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] opacity-40 mb-1">自定义 API 密钥</label>
                          <input 
                            type="password"
                            disabled={tempSettings.video.strategy === 'global'}
                            value={tempSettings.video.apiKey}
                            onChange={(e) => setTempSettings({...tempSettings, video: { ...tempSettings.video, apiKey: e.target.value }})}
                            className="w-full bg-black/20 border border-white/10 rounded-lg p-2.5 text-xs outline-none focus:border-primary/50 disabled:opacity-30"
                            style={{ backgroundColor: currentTheme.bg, color: currentTheme.text }}
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] opacity-40 mb-1">自定义接口地址</label>
                          <input 
                            type="text"
                            disabled={tempSettings.video.strategy === 'global'}
                            value={tempSettings.video.baseUrl}
                            onChange={(e) => setTempSettings({...tempSettings, video: { ...tempSettings.video, baseUrl: e.target.value }})}
                            className="w-full bg-black/20 border border-white/10 rounded-lg p-2.5 text-xs outline-none focus:border-primary/50 disabled:opacity-30"
                            style={{ backgroundColor: currentTheme.bg, color: currentTheme.text }}
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className={`block text-[10px] mb-1 transition-all ${tempSettings.video.model === 'Custom' ? 'opacity-100 font-bold' : 'opacity-40'}`} style={tempSettings.video.model === 'Custom' ? { color: currentTheme.primary } : {}}>
                            {tempSettings.video.model === 'Custom' ? '默认视频模型 (已选自定义)' : '默认视频模型'}
                          </label>
                          <select 
                            value={tempSettings.video.model}
                            onChange={(e) => setTempSettings({...tempSettings, video: { ...tempSettings.video, model: e.target.value }})}
                            className={`w-full bg-black/20 border rounded-lg p-2.5 text-xs outline-none transition-all ${tempSettings.video.model === 'Custom' ? 'border-primary ring-1 ring-primary/20 shadow-[0_0_10px_rgba(var(--primary-rgb),0.1)]' : 'border-white/10'}`}
                            style={{ backgroundColor: currentTheme.bg, color: currentTheme.text }}
                          >
                            {getAvailableModels('video').map(m => (
                              <option key={m} value={m}>{MODEL_DISPLAY_NAMES[m] || m}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className={`block text-[10px] mb-1 transition-all ${tempSettings.video.model === 'Custom' ? 'opacity-100 font-bold' : 'opacity-40'}`} style={tempSettings.video.model === 'Custom' ? { color: currentTheme.primary } : {}}>
                            {tempSettings.video.model === 'Custom' ? '手动输入模型名称 (必填)' : '手动输入模型名称'}
                          </label>
                          <input 
                            type="text"
                            value={tempSettings.video.manualModel}
                            onChange={(e) => setTempSettings({...tempSettings, video: { ...tempSettings.video, manualModel: e.target.value }})}
                            className={`w-full bg-black/20 border rounded-lg p-2.5 text-xs outline-none transition-all ${tempSettings.video.model === 'Custom' ? 'border-primary ring-1 ring-primary/20 shadow-[0_0_10px_rgba(var(--primary-rgb),0.1)]' : 'border-white/10'}`}
                            style={{ backgroundColor: currentTheme.bg, color: currentTheme.text }}
                            placeholder="例如: veo-3.1-fast-generate-preview"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </section>

              {/* 保存按钮 */}
              <div className="flex justify-end gap-4 pt-6 border-t border-white/5">
                <button 
                  onClick={() => setTempSettings(settings)}
                  className="px-8 py-3 rounded-xl border border-white/10 hover:bg-white/5 transition-all text-sm font-bold"
                >
                  重置修改
                </button>
                <button 
                  onClick={handleSaveSettings}
                  className="px-12 py-3 rounded-xl transition-all text-sm font-bold shadow-lg hover:scale-105 active:scale-95"
                  style={{ backgroundColor: currentTheme.primary, color: currentTheme.bg, boxShadow: `0 10px 20px ${currentTheme.glow}` }}
                >
                  保存设置
                </button>
              </div>
            </div>
          )}

          {activeTab === 'agents' && (
            <div className="space-y-8">
              <section className="border border-white/5 rounded-2xl p-6" style={{ backgroundColor: currentTheme.card, backdropFilter: settings.appearance === 'glacial' ? 'blur(10px)' : 'none' }}>
                <h3 className="text-lg font-bold mb-6" style={{ color: currentTheme.primary }}>新增自定义智能体</h3>
                <div className="grid grid-cols-2 gap-6">
                  <div className="col-span-2">
                    <label className="block text-xs font-medium opacity-50 mb-2">智能体名称</label>
                    <input 
                      type="text"
                      value={newAgent.name}
                      onChange={(e) => setNewAgent({...newAgent, name: e.target.value})}
                      className="w-full border border-white/10 rounded-xl p-3 outline-none focus:border-primary/50"
                      style={{ backgroundColor: currentTheme.bg, color: currentTheme.text }}
                      placeholder="例如：复古海报专家"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-xs font-medium opacity-50 mb-2">功能描述</label>
                    <input 
                      type="text"
                      value={newAgent.description}
                      onChange={(e) => setNewAgent({...newAgent, description: e.target.value})}
                      className="w-full border border-white/10 rounded-xl p-3 outline-none focus:border-primary/50"
                      style={{ backgroundColor: currentTheme.bg, color: currentTheme.text }}
                      placeholder="简短描述智能体的核心功能"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-xs font-medium opacity-50 mb-2">使用指南</label>
                    <textarea 
                      value={newAgent.usage}
                      onChange={(e) => setNewAgent({...newAgent, usage: e.target.value})}
                      className="w-full h-24 border border-white/10 rounded-xl p-3 outline-none focus:border-primary/50 resize-none"
                      style={{ backgroundColor: currentTheme.bg, color: currentTheme.text }}
                      placeholder="告诉用户如何使用这个智能体"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-xs font-medium opacity-50 mb-2">核心规则 (System Prompt)</label>
                    <textarea 
                      value={newAgent.rules}
                      onChange={(e) => setNewAgent({...newAgent, rules: e.target.value})}
                      className="w-full h-32 border border-white/10 rounded-xl p-3 outline-none focus:border-primary/50 resize-none"
                      style={{ backgroundColor: currentTheme.bg, color: currentTheme.text }}
                      placeholder="定义智能体的生图逻辑和约束规则"
                    />
                  </div>
                </div>
                <button 
                  onClick={addCustomAgent}
                  className="mt-6 w-full py-3 font-bold rounded-xl transition-all hover:scale-[1.01] active:scale-[0.99]"
                  style={{ backgroundColor: currentTheme.primary, color: currentTheme.bg }}
                >
                  添加至列表
                </button>
              </section>

              <section>
                <h3 className="text-lg font-bold mb-4" style={{ color: currentTheme.primary }}>我的智能体 ({customAgents.length})</h3>
                <div className="grid grid-cols-2 gap-4">
                  {customAgents.map(agent => (
                    <div key={agent.id} className="p-4 border border-white/5 rounded-xl flex justify-between items-center" style={{ backgroundColor: currentTheme.card, backdropFilter: settings.appearance === 'glacial' ? 'blur(10px)' : 'none' }}>
                      <div>
                        <div className="font-bold">{agent.name}</div>
                        <div className="text-xs opacity-50">{agent.description}</div>
                      </div>
                      <button 
                        onClick={() => setCustomAgents(customAgents.filter(a => a.id !== agent.id))}
                        className="p-2 opacity-50 hover:opacity-100 text-red-400"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {activeTab === 'logs' && (
            <div className="h-full flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold" style={{ color: currentTheme.primary }}>系统运行日志 (System Logs)</h3>
                <button 
                  onClick={() => setLogs([])}
                  className="px-4 py-2 bg-white/5 hover:bg-white/10 rounded-lg text-xs font-bold transition-colors border border-white/5"
                >
                  清空日志
                </button>
              </div>
              <div className="flex-1 border border-white/5 rounded-2xl p-4 overflow-y-auto custom-scrollbar font-mono text-[11px]" style={{ backgroundColor: currentTheme.card, backdropFilter: settings.appearance === 'glacial' ? 'blur(10px)' : 'none' }}>
                {logs.length === 0 ? (
                  <div className="h-full flex items-center justify-center opacity-20 italic">
                    暂无运行日志...
                  </div>
                ) : (
                  <div className="space-y-2">
                    {logs.map(log => (
                      <div key={log.id} className="flex flex-col gap-1 border-b border-white/5 pb-2 last:border-none">
                        <div className="flex gap-3">
                          <span className="opacity-30 shrink-0">[{log.timestamp}]</span>
                          <span className={`font-bold shrink-0 ${
                            log.type === 'error' ? 'text-red-400' : 
                            log.type === 'success' ? 'text-green-400' : 
                            log.type === 'warning' ? 'text-yellow-400' : 
                            'text-blue-400'
                          }`}>
                            {log.type.toUpperCase()}
                          </span>
                          <span className="opacity-80 break-all">{log.content}</span>
                        </div>
                        {log.data && (
                          <button 
                            onClick={() => {
                              setDebugResponse(log.data);
                              setShowDebugModal(true);
                            }}
                            className="ml-14 mt-1 px-2 py-1 bg-white/5 hover:bg-white/10 rounded text-[10px] text-zinc-400 border border-white/5 w-fit flex items-center gap-1 transition-colors"
                          >
                            <Eye size={10} /> 查看完整响应
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>
    );
  };

  // --- 主工作台渲染 ---
  const renderMainView = () => (
    <div className="flex flex-col md:flex-row h-screen font-sans overflow-hidden transition-colors duration-700" style={{ backgroundColor: currentTheme.bg, color: currentTheme.text }}>
      {/* 图片放大模态框 */}
      <AnimatePresence>
        {enlargedImage && (
          <div 
            className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/90 backdrop-blur-md cursor-zoom-out"
            onClick={() => setEnlargedImage(null)}
          >
            <motion.div 
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="relative max-w-[95vw] max-h-[95vh]"
              onClick={(e) => e.stopPropagation()}
            >
              <img src={enlargedImage} alt="Enlarged" className="w-auto h-auto max-w-full max-h-[95vh] object-contain rounded-xl shadow-2xl" />
              <button 
                onClick={() => setEnlargedImage(null)}
                className="absolute top-4 right-4 p-3 bg-black/50 hover:bg-black/80 text-white rounded-full backdrop-blur-md transition-all"
              >
                <X size={24} />
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 调试模态框 */}
      <AnimatePresence>
        {showDebugModal && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
            <motion.div 
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="w-full max-w-2xl bg-zinc-900 border border-white/10 rounded-2xl overflow-hidden shadow-2xl flex flex-col max-h-[80vh]"
            >
              <div className="flex items-center justify-between p-4 border-b border-white/5">
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <Eye size={16} className="text-primary" /> 接口响应调试 (Debug Response)
                </h3>
                <div className="flex items-center gap-2">
                  <button 
                    onClick={() => {
                      navigator.clipboard.writeText(JSON.stringify(debugResponse, null, 2));
                      addLog('success', '已复制调试数据到剪贴板');
                    }}
                    className="flex items-center gap-1 px-3 py-1.5 bg-white/5 hover:bg-white/10 rounded-lg text-xs transition-colors"
                  >
                    <Copy size={14} /> 复制 JSON
                  </button>
                  <button onClick={() => setShowDebugModal(false)} className="p-1 hover:bg-white/5 rounded-lg transition-colors">
                    <X size={20} />
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-4 custom-scrollbar bg-black/20">
                <pre className="text-[11px] font-mono text-zinc-400 whitespace-pre-wrap break-all">
                  {JSON.stringify(debugResponse, null, 2)}
                </pre>
              </div>
              <div className="p-4 border-t border-white/5 flex justify-end gap-3">
                <button 
                  onClick={() => {
                    navigator.clipboard.writeText(JSON.stringify(debugResponse, null, 2));
                    addLog('success', '响应内容已复制到剪贴板');
                  }}
                  className="px-4 py-2 bg-white/5 hover:bg-white/10 rounded-xl text-xs font-bold transition-colors border border-white/5"
                >
                  复制 JSON
                </button>
                <button 
                  onClick={() => setShowDebugModal(false)}
                  className="px-6 py-2 bg-primary text-zinc-900 rounded-xl text-xs font-bold hover:opacity-90 transition-all"
                  style={{ backgroundColor: currentTheme.primary }}
                >
                  关闭
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      {/* 中间：创作中心 */}
      <main className={`flex-1 md:flex-none w-full md:w-[400px] lg:w-[500px] xl:w-[650px] shrink-0 flex-col p-4 md:p-6 lg:p-8 border-r border-white/5 overflow-y-auto custom-scrollbar ${mobileTab === 'create' ? 'flex' : 'hidden md:flex'}`}>
        <header className="mb-6 md:mb-8 flex justify-between items-center shrink-0">
          <h1 className="text-xl md:text-2xl font-light tracking-tight opacity-70">创作 <span className="font-semibold opacity-100">中心</span></h1>
          <div className="flex items-center gap-2 text-xs opacity-50">
            <div className="w-2 h-2 rounded-full bg-green-500"></div> 系统就绪
          </div>
        </header>

        <div className="flex-1 flex flex-col gap-6 pb-20 md:pb-0 pr-1 md:pr-4">
          {/* 提示词区域 */}
          <div className="p-4 rounded-2xl border border-white/5" style={{ backgroundColor: currentTheme.card, backdropFilter: settings.appearance === 'glacial' ? 'blur(10px)' : 'none' }}>
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="描述您的创意构思..."
              className="w-full h-32 bg-transparent border-none outline-none resize-none text-lg placeholder:opacity-30"
              style={{ color: currentTheme.text }}
            />
            <div className="flex justify-between items-center mt-2">
              <div className="text-[10px] opacity-30 uppercase tracking-widest">支持自然语言描述</div>
            </div>
          </div>

          {/* 模式与模型选择 */}
          <div className="flex p-1 bg-black/40 rounded-xl border border-white/5">
            <button 
              onClick={() => {
                setMode('image');
                setSelectedModel(getAvailableModels('image')[0]);
              }}
              className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-lg transition-all ${mode === 'image' ? 'bg-primary text-zinc-900 font-bold shadow-lg' : 'text-zinc-500 hover:text-zinc-300'}`}
              style={mode === 'image' ? { backgroundColor: currentTheme.primary } : {}}
            >
              <ImageIcon size={18} /> 图片
            </button>
            <button 
              onClick={() => {
                setMode('video');
                setSelectedModel(getAvailableModels('video')[0]);
              }}
              className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-lg transition-all ${mode === 'video' ? 'bg-primary text-zinc-900 font-bold shadow-lg' : 'text-zinc-500 hover:text-zinc-300'}`}
              style={mode === 'video' ? { backgroundColor: currentTheme.primary } : {}}
            >
              <Video size={18} /> 视频
            </button>
          </div>
          
          {/* 模型选择 */}
          <div className="mb-6">
            <div className="flex justify-between items-center mb-2">
              <h3 className="text-xs uppercase tracking-[0.2em] text-zinc-500 font-semibold">模型选择 (Model)</h3>
              <span className="text-[10px] px-2 py-0.5 rounded bg-primary/10 text-primary border border-primary/20" style={{ color: currentTheme.primary, borderColor: `${currentTheme.primary}33`, backgroundColor: `${currentTheme.primary}1a` }}>
                {getActiveProvider(mode)}
              </span>
            </div>
            <div className="relative">
              <select 
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                className="w-full bg-black/40 border border-white/5 rounded-xl px-4 py-3 text-sm appearance-none outline-none focus:border-primary transition-all"
              >
                {getAvailableModels(mode).map(m => <option key={m} value={m}>{MODEL_DISPLAY_NAMES[m] || m}</option>)}
              </select>
              <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: currentTheme.accent }} size={16} />
            </div>
          </div>

          {/* 智能体选择 */}
          <section>
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-xs uppercase tracking-[0.2em] text-zinc-500 font-semibold">智能体 (Agent)</h3>
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-zinc-500 uppercase tracking-widest">{settings.useAgent ? '开启' : '关闭'}</span>
                <button 
                  onClick={() => setSettings({...settings, useAgent: !settings.useAgent})}
                  className={`w-10 h-5 rounded-full relative transition-all ${settings.useAgent ? 'bg-primary' : 'bg-zinc-800'}`}
                  style={settings.useAgent ? { backgroundColor: currentTheme.primary } : {}}
                >
                  <div className={`absolute top-1 w-3 h-3 rounded-full bg-white transition-all ${settings.useAgent ? 'left-6' : 'left-1'}`} />
                </button>
              </div>
            </div>
            
            <div className={`relative transition-opacity duration-300 ${settings.useAgent ? 'opacity-100' : 'opacity-30 pointer-events-none'}`}>
              <button 
                onClick={() => setShowAgentList(!showAgentList)}
                className="w-full flex items-center justify-between p-4 bg-black/40 border border-white/5 rounded-xl hover:border-primary/30 transition-all"
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-white/5 rounded-lg text-primary" style={{ color: currentTheme.primary }}>
                    <Sparkles size={18} />
                  </div>
                  <div className="text-left">
                    <div className="text-sm font-bold text-white">{selectedAgent.name}</div>
                    <div className="text-[10px] text-zinc-500">{selectedAgent.description}</div>
                  </div>
                </div>
                <ChevronDown className={`transition-transform ${showAgentList ? 'rotate-180' : ''}`} style={{ color: currentTheme.accent }} size={16} />
              </button>

              <AnimatePresence>
                {showAgentList && (
                  <motion.div 
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 10 }}
                    className="absolute top-full left-0 right-0 mt-2 z-50 glass-panel p-2 max-h-80 overflow-y-auto custom-scrollbar animate-in fade-in slide-in-from-top-2"
                  >
                    {allAgents.map(agent => (
                      <button
                        key={agent.id}
                        onClick={() => {
                          setSelectedAgent(agent);
                          setShowAgentList(false);
                        }}
                        className={`w-full flex items-center gap-3 p-3 rounded-lg transition-all mb-1 ${selectedAgent.id === agent.id ? 'bg-primary/20 border border-primary/30' : 'hover:bg-white/5'}`}
                      >
                        <div className="p-2 bg-white/5 rounded-lg" style={{ color: selectedAgent.id === agent.id ? currentTheme.primary : '' }}>
                          {agent.icon || <Sparkles size={18} />}
                        </div>
                        <div className="text-left">
                          <div className="text-sm font-bold text-white flex items-center gap-2">
                            {agent.name}
                            {agent.isCustom && <span className="text-[10px] px-1.5 py-0.5 bg-primary/20 text-primary rounded-full">自定义</span>}
                          </div>
                          <div className="text-[10px] text-zinc-500">{agent.description}</div>
                        </div>
                      </button>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            
            {/* 使用方法提示 */}
            {settings.useAgent && (
              <div className="mt-4 p-4 bg-black/20 border border-dashed border-white/10 rounded-xl">
                <div className="text-[10px] uppercase tracking-widest text-zinc-500 mb-2 font-bold">使用指南</div>
                <p className="text-xs text-zinc-400 leading-relaxed">{selectedAgent.usage}</p>
              </div>
            )}
          </section>

          {/* 图片上传区域 */}
          <section>
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-xs uppercase tracking-[0.2em] text-zinc-500 font-semibold">参考图片 (Images)</h3>
              <span className="text-[10px] text-zinc-600 uppercase tracking-widest">
                {mode === 'image' ? `最多 12 张 (${uploadedImages.length}/12)` : `最多 9 张 (${uploadedImages.length}/9)`}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-3">
              {uploadedImages.map((img, idx) => (
                <div key={idx} className="aspect-square rounded-xl overflow-hidden relative group border border-white/10 bg-black/40">
                  <img src={img} alt={`upload-${idx}`} className="w-full h-full object-cover" />
                  <div className="absolute top-1 left-1 bg-black/60 text-white text-[8px] px-1.5 py-0.5 rounded-md font-bold border border-white/10">
                    {idx + 1}
                  </div>
                  <button 
                    onClick={() => setUploadedImages(uploadedImages.filter((_, i) => i !== idx))}
                    className="absolute top-1 right-1 p-1 bg-red-500/80 text-white rounded-md opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    <Trash2 size={10} />
                  </button>
                </div>
              ))}
              {uploadedImages.length < (mode === 'image' ? 12 : 9) && (
                <div
                  onDragOver={handleDragOver}
                  onDrop={handleDropUpload}
                  onClick={() => fileInputRef.current?.click()}
                  className="aspect-square rounded-xl border border-dashed border-white/10 bg-white/5 flex flex-col items-center justify-center gap-2 text-zinc-600 hover:text-zinc-400 hover:bg-white/10 transition-all cursor-pointer"
                >
                  <Plus size={24} />
                  <input 
                    type="file" 
                    ref={fileInputRef} 
                    onChange={handleFileChange} 
                    className="hidden" 
                    multiple 
                    accept="image/*"
                  />
                </div>
              )}
            </div>
          </section>

          {/* 参数调节 */}
          <section className="flex flex-col gap-6">
             <div className="flex justify-between items-center">
                <span className="text-xs text-zinc-500 uppercase tracking-widest">画面比例</span>
                <div className="flex gap-2 flex-wrap justify-end">
                  {['默认', '1:1', '16:9', '9:16', '3:4', '4:3', '21:9'].map(ratio => (
                    <button 
                      key={ratio} 
                      onClick={() => setAspectRatio(ratio)}
                      className={`px-3 py-1 text-[10px] rounded-lg transition-all border ${aspectRatio === ratio ? 'theme-border-active bg-primary/10 text-primary' : 'bg-black/40 border-white/5 text-zinc-500 hover:border-white/20'}`}
                      style={aspectRatio === ratio ? { borderColor: currentTheme.primary, backgroundColor: `${currentTheme.primary}20`, color: currentTheme.primary } : {}}
                    >
                      {ratio}
                    </button>
                  ))}
                </div>
             </div>
             <div className="flex justify-between items-center">
                <span className="text-xs text-zinc-500 uppercase tracking-widest">分辨率</span>
                <div className="flex gap-2">
                  {mode === 'image' ? (
                    ['1k', '2k', '4k'].map(res => (
                      <button 
                        key={res} 
                        onClick={() => setImageResolution(res)}
                        className={`px-4 py-1 text-[10px] rounded-lg transition-all border ${imageResolution === res ? 'theme-border-active bg-primary/10 text-primary' : 'bg-black/40 border-white/5 text-zinc-500 hover:border-white/20'}`}
                      >
                        {res.toUpperCase()}
                      </button>
                    ))
                  ) : (
                    ['720p', '1080p'].map(res => (
                      <button 
                        key={res} 
                        onClick={() => setVideoResolution(res)}
                        className={`px-4 py-1 text-[10px] rounded-lg transition-all border ${videoResolution === res ? 'theme-border-active bg-primary/10 text-primary' : 'bg-black/40 border-white/5 text-zinc-500 hover:border-white/20'}`}
                      >
                        {res.toUpperCase()}
                      </button>
                    ))
                  )}
                </div>
             </div>
             {mode === 'video' && (
               <div className="flex flex-col gap-3">
                 <div className="flex justify-between items-center">
                   <span className="text-xs text-zinc-500 uppercase tracking-widest">视频时长 (秒)</span>
                   <input 
                     type="number" 
                     min="5" max="25" 
                     value={videoDuration} 
                     onChange={(e) => setVideoDuration(Math.max(5, Math.min(25, Number(e.target.value))))}
                     className="w-16 bg-black/40 border border-white/5 rounded-lg px-2 py-1 text-xs text-center outline-none focus:border-primary transition-all"
                   />
                 </div>
                 <input 
                   type="range" 
                   min="5" max="25" 
                   value={videoDuration} 
                   onChange={(e) => setVideoDuration(Number(e.target.value))}
                   className="w-full accent-primary"
                 />
               </div>
             )}
          </section>

          {/* 实时结果预览 */}
          <AnimatePresence>
            {lastResult && (
              <motion.div 
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="p-4 rounded-2xl border border-primary/20 bg-primary/5 shadow-inner"
              >
                <div className="flex justify-between items-center mb-3">
                  <h4 className="text-[10px] uppercase tracking-widest text-primary font-bold">最新生成结果 (Latest Result)</h4>
                  <button 
                    onClick={() => setLastResult(null)}
                    className="p-1 hover:bg-white/5 rounded-full transition-colors"
                  >
                    <X size={14} className="text-zinc-500" />
                  </button>
                </div>
                
                {lastResult.type === 'text' ? (
                  <div className="text-sm text-zinc-300 leading-relaxed whitespace-pre-wrap max-h-40 overflow-y-auto custom-scrollbar">
                    {lastResult.content}
                  </div>
                ) : lastResult.type === 'video' ? (
                  <div className="rounded-xl overflow-hidden bg-black/40 border border-white/10">
                    <video src={lastResult.content} controls className="w-full max-h-60 object-contain" />
                  </div>
                ) : (
                  <div className="rounded-xl overflow-hidden bg-black/40 border border-white/10 group relative">
                    <img src={lastResult.content} alt="result" className="w-full max-h-60 object-contain" />
                    <button 
                      onClick={() => {
                        const link = document.createElement('a');
                        link.href = lastResult.content;
                        link.download = `creation-${Date.now()}.png`;
                        link.click();
                      }}
                      className="absolute bottom-2 right-2 p-2 bg-black/60 backdrop-blur-md rounded-lg text-white opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      <Download size={16} />
                    </button>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          {/* 生成按钮 */}
          <button 
            onClick={() => handleGenerate()}
            disabled={isGenerating || (!prompt && !settings.useAgent)}
            className="w-full py-5 rounded-2xl text-zinc-900 font-black text-xl tracking-widest uppercase shadow-2xl transition-all hover:scale-[1.02] active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-3"
            style={{ 
              background: isGenerating || (!prompt && !settings.useAgent) ? '#27272a' : (currentTheme.primaryGradient || currentTheme.primary),
              color: (settings.appearance === 'obsidian' || settings.appearance === 'vaporwave') ? '#000' : '#fff',
              boxShadow: isGenerating || (!prompt && !settings.useAgent) ? 'none' : `0 10px 40px ${currentTheme.glow}`
            }}
          >
            {isGenerating ? (
              <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1, ease: "linear" }}>
                <RefreshCw size={24} />
              </motion.div>
            ) : <Zap size={24} fill="currentColor" />}
            {isGenerating ? '正在生成中...' : '立即生成'}
          </button>
        </div>
      </main>

      {/* 右侧：结果展示区 */}
      <section className={`flex-1 p-4 md:p-6 lg:p-8 bg-zinc-900/20 overflow-y-auto custom-scrollbar pb-20 md:pb-8 ${mobileTab === 'gallery' ? 'block' : 'hidden md:block'}`}>
        <header className="flex justify-between items-center mb-6 md:mb-8 shrink-0">
          <h2 className="text-lg md:text-xl font-light text-zinc-400">作品 <span className="text-white font-medium">画廊</span></h2>
          <div className="flex gap-4">
            <div className="flex items-center gap-2 px-3 py-1.5 bg-zinc-900 rounded-full text-xs text-zinc-500">
              <div className="w-2 h-2 rounded-full bg-green-500"></div> 实时同步
            </div>
          </div>
        </header>

        {creations.length === 0 ? (
          <div className="h-[calc(100%-100px)] flex flex-col items-center justify-center text-zinc-700">
            <Layers size={48} strokeWidth={1} className="mb-4 opacity-20" />
            <p className="text-sm tracking-widest uppercase opacity-20">暂无生成内容</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            <AnimatePresence>
              {creations.map((item) => (
                <motion.div
                  key={item.id}
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  draggable="true"
                  onDragStart={(e) => handleGalleryDragStart(e, item)}
                  className="group relative rounded-2xl overflow-hidden border border-white/5 cursor-grab active:cursor-grabbing bg-black/20 aspect-square"
                  onDoubleClick={() => !isMobile && item.type === 'image' && setEnlargedImage(item.url)}
                  onClick={() => isMobile && handleItemClick(item)}
                  onTouchStart={() => handleTouchStart(item.id)}
                  onTouchEnd={handleTouchEnd}
                  onTouchMove={handleTouchMove}
                >
                  {item.type === 'video' ? (
                    <video 
                      src={item.url} 
                      controls 
                      className="w-full h-full object-cover"
                      poster="https://picsum.photos/seed/video/800/450?blur=10"
                    />
                  ) : (
                    <img src={item.url} alt={item.prompt} className="w-full h-full object-cover pointer-events-none" />
                  )}
                  
                  {/* 悬浮菜单按钮 */}
                  <div className="absolute top-3 right-3 z-10">
                    {!isMobile && (
                      <button 
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveMenuId(activeMenuId === item.id ? null : item.id);
                        }}
                        className="p-2 bg-black/40 backdrop-blur-md rounded-xl text-white hover:bg-black/60 transition-all"
                      >
                        <MoreVertical size={18} />
                      </button>
                    )}
                    
                    <AnimatePresence>
                      {activeMenuId === item.id && (
                        <>
                          {isMobile && (
                            <div 
                              className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm" 
                              onClick={(e) => { e.stopPropagation(); setActiveMenuId(null); }}
                            />
                          )}
                          <motion.div 
                            initial={isMobile ? { opacity: 0, scale: 0.9, y: 20 } : { opacity: 0, x: 10 }}
                            animate={isMobile ? { opacity: 1, scale: 1, y: 0 } : { opacity: 1, x: 0 }}
                            exit={isMobile ? { opacity: 0, scale: 0.9, y: 20 } : { opacity: 0, x: 10 }}
                            className={isMobile 
                              ? "fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-64 bg-zinc-900 border border-white/10 rounded-2xl overflow-hidden shadow-2xl"
                              : "absolute right-full mr-2 top-0 w-48 bg-zinc-900 border border-white/10 rounded-xl overflow-hidden shadow-2xl"
                            }
                          >
                            <button 
                              onClick={(e) => {
                                e.stopPropagation();
                                downloadImage(item.url, item.id);
                                setActiveMenuId(null);
                              }}
                              className="w-full p-4 md:p-3 flex items-center gap-3 text-sm md:text-xs hover:bg-white/5 text-left text-white border-b border-white/5 md:border-none"
                            >
                              <Download size={16} /> 保存至本地相册
                            </button>
                            <button 
                              onClick={(e) => {
                                e.stopPropagation();
                                setPrompt(item.prompt);
                                setUploadedImages([item.url]);
                                setMode('image');
                                if (isMobile) setMobileTab('create');
                                setActiveMenuId(null);
                              }}
                              className="w-full p-4 md:p-3 flex items-center gap-3 text-sm md:text-xs hover:bg-white/5 text-left text-white border-b border-white/5 md:border-none"
                            >
                              <ImageIcon size={16} /> 作为参考图
                            </button>
                            <button 
                              onClick={(e) => {
                                e.stopPropagation();
                                const provider = getActiveProvider('image');
                                const targetModel = provider === 'Yunwu' ? 'gemini-3-pro-image-preview' : 'nano-banana-pro';
                                setPrompt(item.prompt);
                                setMode('image');
                                if (isMobile) setMobileTab('create');
                                handleGenerate(item.prompt, targetModel, item.referenceImages || [item.url]);
                                setActiveMenuId(null);
                              }}
                              className="w-full p-4 md:p-3 flex items-center gap-3 text-sm md:text-xs hover:bg-white/5 text-left text-mint border-b border-white/5 md:border-none"
                              style={{ color: currentTheme.primary }}
                            >
                              <RefreshCw size={16} /> Nanobanana Pro 重做
                            </button>
                            <button 
                              onClick={(e) => {
                                e.stopPropagation();
                                setCreations(creations.filter(c => c.id !== item.id));
                                setActiveMenuId(null);
                              }}
                              className="w-full p-4 md:p-3 flex items-center gap-3 text-sm md:text-xs hover:bg-red-500/10 text-red-400 text-left"
                            >
                              <Trash2 size={16} /> 删除作品
                            </button>
                          </motion.div>
                        </>
                      )}
                    </AnimatePresence>
                  </div>

                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-4 opacity-0 group-hover:opacity-100 transition-opacity">
                    <p className="text-[10px] text-zinc-300 line-clamp-2 mb-2">{item.prompt}</p>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}
      </section>
    </div>
  );

  if (isExpired) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-black/90 text-white">
        <div className="text-center p-8 bg-[#161618] border border-white/10 rounded-3xl shadow-2xl">
          <h1 className="text-2xl font-bold mb-4">账号已过期</h1>
          <p className="mb-6 opacity-60">您的时长已用尽，请激活账号以继续使用核心功能。</p>
          <ActivationComponent />
          <button onClick={() => logout()} className="mt-4 text-red-500 text-sm">退出登录</button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden transition-colors duration-700" style={{ backgroundColor: currentTheme.bg, color: currentTheme.text }}>
      {/* 登录注册遮罩 */}
      {!user && renderLoginView()}
      {user && !user.emailVerified && user.email !== 'monsterlok1987@gmail.com' && renderVerificationView()}

      {/* 注册成功提示弹窗 */}
      <AnimatePresence>
        {showVerificationModal && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/90 backdrop-blur-xl">
            <motion.div 
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="w-full max-w-md bg-[#161618] border border-white/10 rounded-3xl p-8 text-center shadow-2xl"
            >
              <div className="w-16 h-16 bg-green-500/20 rounded-2xl flex items-center justify-center mx-auto mb-6 border border-green-500/10">
                <Check size={32} className="text-green-500" />
              </div>
              <h1 className="text-2xl font-bold mb-4">注册成功！</h1>
              <p className="text-sm opacity-60 mb-8 leading-relaxed">
                恭喜您注册成为AIShow的VIP用户，请点击下方按钮进行验证！<br/>
                验证邮件已发送至 <span className="text-primary font-bold" style={{ color: currentTheme.primary }}>{authEmail}</span>
              </p>
              <button 
                onClick={() => {
                  setShowVerificationModal(false);
                  setAuthMode('login');
                }}
                className="w-full py-3.5 rounded-xl bg-primary text-bg font-bold hover:scale-[1.02] transition-all"
                style={{ backgroundColor: currentTheme.primary, color: currentTheme.bg }}
              >
                我知道了，去登录
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <Sidebar view={view} setView={setView} activeTab={activeTab} setActiveTab={setActiveTab} currentTheme={currentTheme} userProfile={userProfile} />

      <main className="flex-1 overflow-hidden">
        {view === 'settings' ? renderSettingsView() : renderMainView()}
      </main>
      
      {/* 移动端底部导航 (全局显示) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-50 flex items-center justify-around p-3 border-t border-white/5 bg-black/80 backdrop-blur-xl shrink-0">
        <button 
          onClick={() => { setView('main'); setMobileTab('create'); }}
          className={`flex flex-col items-center gap-1 p-2 rounded-xl transition-colors ${view === 'main' && mobileTab === 'create' ? 'text-primary' : 'text-zinc-500'}`}
          style={view === 'main' && mobileTab === 'create' ? { color: currentTheme.primary } : {}}
        >
          <Sparkles size={20} />
          <span className="text-[10px] font-medium">创作</span>
        </button>
        <button 
          onClick={() => { setView('main'); setMobileTab('gallery'); }}
          className={`flex flex-col items-center gap-1 p-2 rounded-xl transition-colors ${view === 'main' && mobileTab === 'gallery' ? 'text-primary' : 'text-zinc-500'}`}
          style={view === 'main' && mobileTab === 'gallery' ? { color: currentTheme.primary } : {}}
        >
          <Library size={20} />
          <span className="text-[10px] font-medium">画廊</span>
        </button>
        <button 
          onClick={() => { setView('settings'); setActiveTab('system'); }}
          className={`flex flex-col items-center gap-1 p-2 rounded-xl transition-colors ${view === 'settings' && activeTab === 'system' ? 'text-primary' : 'text-zinc-500'}`}
          style={view === 'settings' && activeTab === 'system' ? { color: currentTheme.primary } : {}}
        >
          <Settings size={20} />
          <span className="text-[10px] font-medium">设置</span>
        </button>
        <button 
          onClick={() => { setView('settings'); setActiveTab('agents'); }}
          className={`flex flex-col items-center gap-1 p-2 rounded-xl transition-colors ${view === 'settings' && activeTab === 'agents' ? 'text-primary' : 'text-zinc-500'}`}
          style={view === 'settings' && activeTab === 'agents' ? { color: currentTheme.primary } : {}}
        >
          <Compass size={20} />
          <span className="text-[10px] font-medium">智能体</span>
        </button>
        {userProfile?.role === 'admin' && (
          <button 
            onClick={() => { setView('settings'); setActiveTab('admin'); }}
            className={`flex flex-col items-center gap-1 p-2 rounded-xl transition-colors ${view === 'settings' && activeTab === 'admin' ? 'text-primary' : 'text-zinc-500'}`}
            style={view === 'settings' && activeTab === 'admin' ? { color: currentTheme.primary } : {}}
          >
            <Key size={20} />
            <span className="text-[10px] font-medium">管理</span>
          </button>
        )}
      </nav>
    </div>
  );
}
