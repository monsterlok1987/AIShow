import React, { useState } from 'react';
import { auth } from '../firebase';

export const ActivationComponent: React.FC = () => {
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);

  const handleActivate = async () => {
    setLoading(true);
    try {
      const user = auth.currentUser;
      if (!user) throw new Error('请先登录');
      const response = await fetch('/api/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: user.uid, activationCode: code }),
      });
      
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || '激活失败');
      }
      alert('激活成功！');
      window.location.reload(); // 刷新以更新状态
    } catch (e) {
      alert(e instanceof Error ? e.message : '未知错误');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-4 border rounded-xl bg-[#161618] border-white/10 shadow-sm">
      <h2 className="text-lg font-semibold text-white">激活账号</h2>
      <input 
        className="bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-sm outline-none focus:border-primary transition-colors w-full my-2 text-white"
        value={code} 
        onChange={(e) => setCode(e.target.value)} 
        placeholder="输入激活码" 
      />
      <button 
        className="bg-primary text-bg px-4 py-2 rounded-xl font-bold w-full"
        style={{ backgroundColor: '#FFB800', color: '#0A0A0B' }}
        onClick={handleActivate} 
        disabled={loading}
      >
        {loading ? '激活中...' : '立即激活'}
      </button>
    </div>
  );
};
