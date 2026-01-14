import React, { useState, useEffect, useRef } from 'react';
import { Clock, CheckCircle, AlertTriangle, ArrowRight, Brain, Activity, Send, Copy, TrendingUp, DollarSign, Zap } from 'lucide-react';
import { initializeApp } from 'firebase/app';
import { getFirestore, collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { getAuth, signInAnonymously } from 'firebase/auth';

/**
 * ==============================================================================
 * 配置区域 (Configuration)
 * ==============================================================================
 */

// 1. Firebase 配置 (请务必在此填入你的配置，否则无法收集数据)
const firebaseConfig = {
  apiKey: "", 
  authDomain: "",
  projectId: "",
  storageBucket: "",
  messagingSenderId: "",
  appId: ""
};

// 2. 场景定义
const SCENARIOS = [
  {
    id: "S1",
    group: "Routine",
    domain: "Sports",
    type: "Probability",
    icon: <Activity className="w-6 h-6 text-indigo-600" />,
    title: "NBA 常规赛预测",
    description: "本周六，胜率 72% 的波士顿凯尔特人队将在主场迎战胜率 28% 的底特律活塞队。两队目前均无核心球员受伤，且凯尔特人队刚休息了 2 天，体能充沛。",
    targetUnit: "概率 (%)",
    questionPrompt: "请预测波士顿凯尔特人队赢得这场比赛的概率 (0-100%)",
    knowledgeQuestions: [
      {
        q: "在 NBA 规则中，'背靠背' (Back-to-back) 比赛通常意味着什么？",
        options: ["连续两天有比赛", "两队得分交替上升", "在客场连续打两场", "首发阵容全部轮换"],
        answer: 0
      },
      {
        q: "NBA 统计学中，标准的'主场优势'通常折算为多少分差？",
        options: ["0-1 分", "2-3 分", "6-8 分", "10 分以上"],
        answer: 1
      },
      {
        q: "当强队 (胜率>70%) 主场迎战弱队 (胜率<30%) 时，历史平均胜率约为？",
        options: ["50%", "65%", "85%", "99%"],
        answer: 2
      }
    ]
  },
  {
    id: "S7",
    group: "Extreme",
    domain: "Finance",
    type: "Value",
    icon: <DollarSign className="w-6 h-6 text-emerald-600" />,
    title: "加密货币突发事件",
    description: "突发新闻：主要监管机构刚刚宣布对全球最大的加密货币交易所发起反洗钱调查，并冻结了部分资产。市场恐慌指数 (FGI) 在过去 1 小时内从 45 飙升至 88 (极度恐慌)。当前比特币价格为 $65,000。",
    targetUnit: "跌幅 (%)",
    questionPrompt: "请预测未来 24 小时内比特币的最大跌幅是多少？(输入正数，例如跌 5% 输入 5)",
    knowledgeQuestions: [
      {
        q: "在加密货币合约交易中，'爆仓' (Liquidation) 通常会引发什么？",
        options: ["价格反弹", "连锁下跌效应", "交易手续费降低", "网络拥堵"],
        answer: 1
      },
      {
        q: "USDT 等稳定币'脱锚' (De-peg) 意味着价格偏离了什么？",
        options: ["1 美元", "比特币价格", "以太坊价格", "黄金价格"],
        answer: 0
      },
      {
        q: "在此类监管黑天鹅事件中，市场通常首先出现的反应是？",
        options: ["散户抄底", "机构抛售与流动性枯竭", "交易所暂停注册", "矿工停机"],
        answer: 1
      }
    ]
  },
  {
    id: "S8",
    group: "Extreme",
    domain: "Startup",
    type: "Binary",
    icon: <Zap className="w-6 h-6 text-amber-500" />,
    title: "独角兽企业的命运",
    description: "某估值 20 亿的独角兽 AI 公司今日被爆出现金流断裂，创始人面临欺诈诉讼。虽然员工大量离职，但有传言称某科技巨头正考虑以低价收购其专利资产。",
    targetUnit: "是/否",
    questionPrompt: "你认为该公司在未来 1 年内会正式倒闭/破产清算吗？",
    knowledgeQuestions: [
      {
        q: "在风险投资清算中，'清算优先权' (Liquidation Preference) 保护的是谁？",
        options: ["创始人", "普通员工", "早期投资人", "政府"],
        answer: 2
      },
      {
        q: "对于烧钱阶段的初创公司，估值逻辑通常更看重什么？",
        options: ["净利润", "营收增长率 (Revenue Growth)", "固定资产", "分红比例"],
        answer: 1
      },
      {
        q: "当创始人面临诉讼时，投资协议中的'坏离职者' (Bad Leaver) 条款会导致？",
        options: ["创始人股份被低价回购或没收", "创始人获得额外赔偿", "公司自动上市", "无影响"],
        answer: 0
      }
    ]
  }
];

export default function ForecastingExperiment() {
  // --- State ---
  const [step, setStep] = useState('intro');
  const [currentScenarioIndex, setCurrentScenarioIndex] = useState(0);
  const [userId, setUserId] = useState('');
  const [completionCode, setCompletionCode] = useState('');
  
  // Knowledge Check State
  const [currentKQuestionIndex, setCurrentKQuestionIndex] = useState(0);
  const [kAnswers, setKAnswers] = useState([]); 
  const [timeLeft, setTimeLeft] = useState(20);
  
  // Prediction State
  const [predictionValue, setPredictionValue] = useState(''); 
  const [confidence, setConfidence] = useState(50);
  
  // Metrics (Timing)
  const [stepStartTime, setStepStartTime] = useState(Date.now());
  const [kResponseTimes, setKResponseTimes] = useState([]); 
  const [pResponseTime, setPResponseTime] = useState(0);    
  
  // Data Collection
  const [allData, setAllData] = useState([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  // Refs
  const timerRef = useRef(null);
  const dbRef = useRef(null);
  const authRef = useRef(null);

  // --- Init ---
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const credamoId = urlParams.get('c_id') || urlParams.get('user_id') || urlParams.get('sub_id');
    const finalId = credamoId || 'u_' + Math.random().toString(36).substr(2, 9);
    setUserId(finalId);

    const code = `CR-${finalId.slice(-4)}-${Date.now().toString().slice(-4)}`.toUpperCase();
    setCompletionCode(code);

    if (firebaseConfig.apiKey) {
      try {
        const app = initializeApp(firebaseConfig);
        dbRef.current = getFirestore(app);
        authRef.current = getAuth(app);
        signInAnonymously(authRef.current).catch(console.error);
      } catch (e) {
        console.error("Firebase init error:", e);
      }
    }
  }, []);

  // --- Timers ---
  useEffect(() => {
    if (step === 'knowledge') {
      setStepStartTime(Date.now());
      setTimeLeft(20);
      timerRef.current = setInterval(() => {
        setTimeLeft((prev) => {
          if (prev <= 1) {
            handleAnswerKnowledge(-1);
            return 20;
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => clearInterval(timerRef.current);
  }, [step, currentKQuestionIndex]);

  useEffect(() => {
    if (step === 'prediction') {
      setStepStartTime(Date.now());
    }
  }, [step]);


  // --- Handlers ---
  const handleStart = () => {
    setStep('knowledge');
    setCurrentKQuestionIndex(0);
    setKAnswers([]);
    setKResponseTimes([]);
  };

  const handleAnswerKnowledge = (optionIndex) => {
    clearInterval(timerRef.current);
    const timeTaken = Date.now() - stepStartTime;
    setKResponseTimes(prev => [...prev, timeTaken]);

    const scenario = SCENARIOS[currentScenarioIndex];
    const currentQ = scenario.knowledgeQuestions[currentKQuestionIndex];
    const isCorrect = optionIndex === currentQ.answer;
    
    const newAnswers = [...kAnswers, isCorrect];
    setKAnswers(newAnswers);

    if (currentKQuestionIndex < 2) {
      setCurrentKQuestionIndex(prev => prev + 1);
    } else {
      setStep('prediction');
    }
  };

  const handleSubmitPrediction = async () => {
    setIsSubmitting(true);
    const predictTimeTaken = Date.now() - stepStartTime;
    setPResponseTime(predictTimeTaken);

    const scenario = SCENARIOS[currentScenarioIndex];
    const kScore = kAnswers.filter(Boolean).length;

    const payload = {
      user_id: userId,
      scenario_id: scenario.id,
      scenario_group: scenario.group,
      is_ai: 0,
      knowledge_score: kScore,
      prediction_val: predictionValue,
      confidence_level: confidence,
      k_response_times_ms: kResponseTimes,
      p_response_time_ms: predictTimeTaken,
      completion_code: completionCode,
      timestamp: new Date().toISOString(),
      raw_k_answers: kAnswers
    };

    const updatedData = [...allData, payload];
    setAllData(updatedData);

    if (dbRef.current) {
      try {
        await addDoc(collection(dbRef.current, "experiment_data"), {
          ...payload,
          timestamp: serverTimestamp()
        });
      } catch (e) {
        console.error("Save to cloud failed:", e);
      }
    }

    setTimeout(() => {
      setIsSubmitting(false);
      setPredictionValue('');
      setConfidence(50);
      if (currentScenarioIndex < SCENARIOS.length - 1) {
        setStep('feedback');
      } else {
        setStep('finished');
      }
    }, 500);
  };

  const nextScenario = () => {
    setCurrentScenarioIndex(prev => prev + 1);
    setStep('knowledge');
    setCurrentKQuestionIndex(0);
    setKAnswers([]);
    setKResponseTimes([]);
  };

  const copyToClipboard = () => {
    navigator.clipboard.writeText(completionCode);
    alert('验证码已复制！请返回 Credamo 粘贴。');
  };

  // --- UI Components ---
  const ProgressBar = () => (
    <div className="w-full h-1.5 bg-slate-100 rounded-full mb-8 overflow-hidden">
      <div 
        className="h-full bg-gradient-to-r from-indigo-500 to-purple-500 transition-all duration-700 ease-out shadow-[0_0_10px_rgba(99,102,241,0.5)]"
        style={{ width: `${((currentScenarioIndex) / SCENARIOS.length) * 100}%` }}
      ></div>
    </div>
  );

  // --- Views ---

  if (step === 'intro') {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 font-sans text-slate-800">
        <div className="max-w-xl w-full bg-white shadow-2xl shadow-slate-200/50 rounded-3xl p-10 border border-white">
          <div className="text-center mb-10">
            <div className="w-20 h-20 bg-indigo-50 rounded-2xl flex items-center justify-center mx-auto mb-6 shadow-sm transform rotate-3">
              <Brain className="w-10 h-10 text-indigo-600" />
            </div>
            <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight">人类 vs AI：预测能力实验</h1>
            <div className="inline-flex items-center gap-2 mt-4 px-4 py-1.5 bg-slate-100 rounded-full text-xs font-medium text-slate-500">
              <span className="w-2 h-2 bg-green-400 rounded-full animate-pulse"></span>
              ID: {userId}
            </div>
          </div>
          
          <div className="bg-amber-50 border border-amber-100 rounded-xl p-5 mb-8">
            <h3 className="flex items-center gap-2 text-amber-800 font-bold text-sm mb-2">
              <AlertTriangle className="w-4 h-4" /> 实验说明
            </h3>
            <ul className="space-y-2 text-sm text-amber-900/80 pl-1">
              <li className="flex items-start gap-2">
                <span className="mt-1.5 w-1 h-1 bg-amber-400 rounded-full"></span>
                您将完成 {SCENARIOS.length} 个不同领域的预测场景。
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-1.5 w-1 h-1 bg-amber-400 rounded-full"></span>
                每个场景前有 3 道快速知识测验（每题限时 20 秒）。
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-1.5 w-1 h-1 bg-amber-400 rounded-full"></span>
                <strong>重要：</strong>完成后请复制验证码填回问卷平台。
              </li>
            </ul>
          </div>

          <button 
            onClick={handleStart}
            className="group w-full bg-slate-900 hover:bg-indigo-600 text-white font-bold py-4 px-8 rounded-2xl transition-all duration-300 shadow-lg shadow-slate-200 hover:shadow-indigo-200 flex items-center justify-center gap-2 transform hover:-translate-y-0.5"
          >
            开始实验 <ArrowRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
          </button>
        </div>
      </div>
    );
  }

  if (step === 'knowledge') {
    const scenario = SCENARIOS[currentScenarioIndex];
    const question = scenario.knowledgeQuestions[currentKQuestionIndex];

    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 font-sans text-slate-800">
        <div className="max-w-lg w-full bg-white shadow-xl shadow-slate-200/40 rounded-3xl p-8 relative border border-white">
          <ProgressBar />
          
          <div className="flex justify-between items-center mb-8">
            <div className="flex items-center gap-2">
              <span className="bg-indigo-50 text-indigo-700 px-3 py-1 rounded-lg text-xs font-bold uppercase tracking-wider border border-indigo-100">
                {scenario.domain}
              </span>
              <span className="text-xs font-medium text-slate-400">
                知识测验 {currentKQuestionIndex + 1} / 3
              </span>
            </div>
            <div className={`flex items-center gap-1.5 font-mono font-bold text-sm transition-colors duration-300 ${timeLeft < 5 ? 'text-red-500' : 'text-slate-400'}`}>
              <Clock className={`w-4 h-4 ${timeLeft < 5 ? 'animate-pulse' : ''}`} /> 
              00:{timeLeft < 10 ? `0${timeLeft}` : timeLeft}
            </div>
          </div>

          <h3 className="text-xl font-bold text-slate-900 mb-8 leading-relaxed">
            {question.q}
          </h3>

          <div className="space-y-3">
            {question.options.map((opt, idx) => (
              <button
                key={idx}
                onClick={() => handleAnswerKnowledge(idx)}
                className="group w-full text-left p-5 rounded-xl border border-slate-200 bg-white hover:border-indigo-500 hover:bg-indigo-50/50 hover:shadow-md transition-all duration-200 text-slate-600 hover:text-indigo-900 font-medium active:scale-[0.98]"
              >
                <div className="flex items-center gap-3">
                  <div className="w-6 h-6 rounded-full border-2 border-slate-200 group-hover:border-indigo-500 flex items-center justify-center text-[10px] text-slate-300 group-hover:text-indigo-600 transition-colors">
                    {String.fromCharCode(65 + idx)}
                  </div>
                  {opt}
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (step === 'prediction') {
    const scenario = SCENARIOS[currentScenarioIndex];

    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 font-sans text-slate-800">
        <div className="max-w-xl w-full bg-white shadow-xl shadow-slate-200/40 rounded-3xl p-8 border border-white">
          <ProgressBar />

          <div className="mb-8">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2 bg-slate-100 rounded-xl">
                {scenario.icon || <Activity className="w-6 h-6 text-slate-600" />}
              </div>
              <h2 className="text-2xl font-bold text-slate-900">{scenario.title}</h2>
            </div>
            <div className="bg-slate-50 border border-slate-100 p-6 rounded-2xl text-slate-600 leading-relaxed text-sm">
              {scenario.description}
            </div>
          </div>

          <div className="mb-10">
            <label className="block text-sm font-bold text-slate-900 mb-4 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-indigo-600"/> 
              任务：{scenario.questionPrompt}
            </label>

            {scenario.type === 'Probability' && (
              <div className="bg-slate-50 p-6 rounded-2xl border border-slate-100">
                <div className="flex justify-between mb-4 text-xs font-bold text-slate-400 uppercase tracking-wider">
                  <span>不可能 (0%)</span>
                  <span>必然 (100%)</span>
                </div>
                <div className="relative mb-6">
                  <input 
                    type="range" min="0" max="100" 
                    value={predictionValue === '' ? 50 : predictionValue} 
                    onChange={(e) => setPredictionValue(Number(e.target.value))}
                    className="w-full h-3 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-indigo-600 hover:accent-indigo-500 transition-all"
                  />
                  <div 
                    className="absolute -top-10 -ml-4 bg-indigo-600 text-white text-xs font-bold px-2 py-1 rounded transform transition-all pointer-events-none after:content-[''] after:absolute after:top-full after:left-1/2 after:-ml-1 after:border-4 after:border-transparent after:border-t-indigo-600"
                    style={{ left: `${predictionValue === '' ? 50 : predictionValue}%` }}
                  >
                    {predictionValue === '' ? 50 : predictionValue}%
                  </div>
                </div>
              </div>
            )}

            {scenario.type === 'Value' && (
               <div className="relative group">
                 <input 
                  type="number" 
                  placeholder="0.0"
                  value={predictionValue}
                  onChange={(e) => setPredictionValue(e.target.value)}
                  className="w-full p-5 text-3xl font-mono font-bold text-center bg-slate-50 border-2 border-slate-200 rounded-2xl focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-indigo-500/10 transition-all placeholder:text-slate-300 text-slate-800"
                 />
                 <span className="absolute right-6 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-sm pointer-events-none group-focus-within:text-indigo-500 transition-colors">
                   {scenario.targetUnit}
                 </span>
               </div>
            )}

            {scenario.type === 'Binary' && (
              <div className="flex gap-4">
                <button 
                  onClick={() => setPredictionValue(1)}
                  className={`flex-1 py-5 rounded-2xl border-2 font-bold transition-all duration-200 active:scale-95 ${predictionValue === 1 ? 'border-indigo-600 bg-indigo-50 text-indigo-700 shadow-inner' : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:bg-slate-50'}`}
                >
                  是 (Yes)
                </button>
                <button 
                  onClick={() => setPredictionValue(0)}
                  className={`flex-1 py-5 rounded-2xl border-2 font-bold transition-all duration-200 active:scale-95 ${predictionValue === 0 ? 'border-indigo-600 bg-indigo-50 text-indigo-700 shadow-inner' : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:bg-slate-50'}`}
                >
                  否 (No)
                </button>
              </div>
            )}
          </div>

          <div className="mb-8 border-t border-slate-100 pt-6">
            <div className="flex justify-between items-center mb-3">
              <label className="text-sm font-bold text-slate-500">
                信心自评 (Confidence)
              </label>
              <span className="text-sm font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded">
                {confidence}%
              </span>
            </div>
            <input 
              type="range" min="0" max="100" 
              value={confidence} 
              onChange={(e) => setConfidence(Number(e.target.value))}
              className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-slate-600"
            />
            <div className="flex justify-between text-[10px] font-bold text-slate-300 uppercase mt-2">
              <span>完全瞎蒙</span>
              <span>绝对确信</span>
            </div>
          </div>

          <button 
            onClick={handleSubmitPrediction}
            disabled={predictionValue === '' || isSubmitting}
            className="w-full bg-slate-900 hover:bg-indigo-600 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed text-white font-bold py-4 rounded-2xl transition-all duration-300 shadow-lg shadow-slate-200 hover:shadow-indigo-200 flex items-center justify-center gap-2 active:transform active:scale-[0.98]"
          >
            {isSubmitting ? '提交中...' : '提交预测'} <Send className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  if (step === 'feedback') {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="text-center animate-[fadeIn_0.5s_ease-out]">
          <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6 shadow-sm">
            <CheckCircle className="w-10 h-10 text-green-600" />
          </div>
          <h2 className="text-2xl font-bold text-slate-900 mb-2">预测已记录</h2>
          <p className="text-slate-500 mb-8">正在加载下一个场景...</p>
          <button 
            onClick={nextScenario}
            className="bg-indigo-600 text-white px-10 py-3 rounded-full font-bold shadow-lg shadow-indigo-200 hover:bg-indigo-700 hover:shadow-indigo-300 transition-all hover:-translate-y-0.5"
          >
            继续 (Scenario {currentScenarioIndex + 2}/{SCENARIOS.length})
          </button>
        </div>
      </div>
    );
  }

  if (step === 'finished') {
    return (
      <div className="min-h-screen bg-gradient-to-br from-indigo-50 to-slate-100 flex flex-col items-center justify-center p-4 font-sans text-slate-800">
        <div className="max-w-md w-full bg-white shadow-2xl shadow-indigo-100 rounded-3xl p-10 text-center border border-white">
          <div className="inline-flex p-4 rounded-2xl bg-green-50 mb-6 ring-4 ring-green-50/50">
            <CheckCircle className="w-12 h-12 text-green-500" />
          </div>
          <h1 className="text-3xl font-extrabold text-slate-900 mb-2">实验完成！</h1>
          <p className="text-slate-500 mb-8 leading-relaxed">感谢您的参与。请复制下方的验证码，并粘贴回问卷平台以领取报酬。</p>

          <div className="bg-slate-50 p-6 rounded-2xl border-2 border-slate-100 border-dashed mb-8 relative group hover:border-indigo-300 transition-colors">
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2">Completion Code</p>
            <div className="text-3xl font-mono font-bold text-indigo-600 tracking-wider select-all">
              {completionCode}
            </div>
          </div>

          <button 
            onClick={copyToClipboard}
            className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-4 rounded-2xl transition-all shadow-xl shadow-indigo-200 hover:shadow-indigo-300 flex items-center justify-center gap-2 active:scale-[0.98]"
          >
            <Copy className="w-5 h-5" /> 复制验证码
          </button>
          
          <div className="mt-6 text-xs text-slate-400 flex flex-col gap-1">
            <span>复制后请回到 Credamo 页面粘贴。</span>
            <span className="font-mono opacity-50">Session ID: {userId}</span>
          </div>
        </div>
      </div>
    );
  }

  return null;
}