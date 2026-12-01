'use client';

import React, { useState, useRef, useEffect } from 'react';
import { X, Send, User, Bot, ShoppingCart, CheckCircle } from 'lucide-react';
import { formatCurrency } from '@/lib/utils';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import Link from 'next/link';
import { showAddedToCart } from '@/lib/sweetalert';
import { getPrimaryMedicineImage, handleMedicineImageError } from '@/lib/medicineImages';

interface Message {
  id: string;
  sender: 'user' | 'bot';
  type: 'text' | 'medicine';
  text: string;
  medicines?: any[];
  action?: { label: string; href: string };
}

type ChatLanguage = 'en' | 'hi' | 'hinglish';

export default function Chatbot() {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([
    {
      id: '1',
      sender: 'bot',
      type: 'text',
      text: "👋 Hi there! I'm DoseBot, your personal health & pharmacy assistant. How are you doing today? Feel free to chat with me in English, Hindi, or Hinglish!"
    }
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [addedItems, setAddedItems] = useState<Record<string, boolean>>({});
  const [conversationLanguage, setConversationLanguage] = useState<ChatLanguage | null>(null);
  const [contextOrderId, setContextOrderId] = useState<number | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const { addToCart } = useCart();
  const { user } = useAuth();

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    if (isOpen) {
      scrollToBottom();
    }
  }, [messages, isOpen]);

  useEffect(() => {
    // Only auto-open on desktop screens (>= 1024px) after a gentle delay; never hijack the mobile phone screen
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      return;
    }
    const timer = setTimeout(() => {
      setIsOpen(true);
    }, 4000);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    setContextOrderId(null);
  }, [user?.id]);

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!input.trim()) return;

    const userText = input.trim();
    setInput('');

    // Add user message
    const newMessages = [...messages, { id: Date.now().toString(), sender: 'user', type: 'text', text: userText } as Message];
    setMessages(newMessages);
    setIsLoading(true);

    try {
      const accessToken = typeof window !== 'undefined' ? localStorage.getItem('accessToken') : null;
      const res = await fetch('/api/chatbot', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
        },
        body: JSON.stringify({ query: userText, language: conversationLanguage, contextOrderId })
      });

      const data = await res.json();

      if (data.success && data.data) {
        if (data.data.language) setConversationLanguage(data.data.language as ChatLanguage);
        if (data.data.contextOrderId) setContextOrderId(Number(data.data.contextOrderId));
        setMessages(prev => [...prev, {
          id: (Date.now() + 1).toString(),
          sender: 'bot',
          type: data.data.type,
          text: data.data.message,
          medicines: data.data.medicines,
          action: data.data.action
        } as Message]);
      } else if (data.code === 'AUTH_REQUIRED' && data.message) {
        setMessages(prev => [...prev, {
          id: (Date.now() + 1).toString(),
          sender: 'bot',
          type: 'text',
          text: data.message
        } as Message]);
      } else {
        throw new Error('Invalid response');
      }
    } catch (err) {
      setMessages(prev => [...prev, {
        id: (Date.now() + 1).toString(),
        sender: 'bot',
        type: 'text',
        text: 'Sorry, I am having trouble connecting to the server right now. Please try again later.'
      } as Message]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleAddToCart = (medicine: any) => {
    const imageUrl = getPrimaryMedicineImage(medicine.images);

    addToCart({
      id: medicine.id,
      name: medicine.name,
      price: Number(medicine.discountPrice) || Number(medicine.price),
      quantity: 1,
      image: imageUrl,
      prescriptionRequired: medicine.prescriptionRequired || false
    });
    setAddedItems(prev => ({ ...prev, [medicine.id]: true }));
    showAddedToCart(medicine.name);
  };

  return (
    <>
      {/* Mobile Backdrop when Chatbot is open */}
      {isOpen && (
        <div 
          className="fixed inset-0 bg-slate-900/30 backdrop-blur-xs z-[90] sm:hidden animate-in fade-in duration-200" 
          onClick={() => setIsOpen(false)} 
        />
      )}

      {/* Floating Action Stack: Chatbot above WhatsApp Button */}
      <div className="fixed bottom-4 right-3 sm:bottom-6 sm:right-6 z-[100] flex flex-col items-end gap-2.5 pointer-events-none max-w-[calc(100vw-24px)]">
        {/* Chatbot Window */}
        {isOpen && (
          <div className="pointer-events-auto flex flex-col bg-white overflow-hidden shadow-2xl animate-in slide-in-from-bottom-5 duration-300 w-[calc(100vw-24px)] sm:w-[360px] max-w-[360px] h-[360px] sm:h-[440px] max-h-[calc(100vh-165px)] rounded-2xl sm:rounded-3xl border border-slate-200/90">

          {/* Header */}
          <div className="bg-brand-600 p-3.5 sm:p-4 flex items-center justify-between shadow-sm">
            <div className="flex items-center gap-2.5 sm:gap-3">
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white/20 flex items-center justify-center">
                <Bot className="w-5 h-5 sm:w-6 sm:h-6 text-white" />
              </div>
              <div>
                <h3 className="font-extrabold text-white text-sm sm:text-base leading-tight">DoseBot Assistant</h3>
                <p className="text-[11px] sm:text-xs text-brand-100 font-medium flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-400"></span> Online
                </p>
              </div>
            </div>

            {/* Close Button inside the chatbot */}
            <button
              onClick={() => setIsOpen(false)}
              className="p-1.5 text-white/90 hover:text-white hover:bg-white/20 bg-white/10 rounded-full transition-all active:scale-95 cursor-pointer"
              aria-label="Close Chatbot"
              title="Close"
            >
              <X className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </div>

          {/* Messages Area */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50/50">
            {messages.map((msg) => (
              <div key={msg.id} className={`flex gap-3 ${msg.sender === 'user' ? 'flex-row-reverse' : 'flex-row'}`}>
                <div className={`w-8 h-8 rounded-full flex-shrink-0 flex items-center justify-center ${msg.sender === 'user' ? 'bg-slate-200 text-slate-600' : 'bg-brand-100 text-brand-600'}`}>
                  {msg.sender === 'user' ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
                </div>

                <div className={`max-w-[85%] space-y-2`}>
                  <div className={`p-3 rounded-2xl text-sm ${msg.sender === 'user' ? 'bg-brand-600 text-white rounded-tr-none' : 'bg-white border border-slate-200 text-slate-700 shadow-sm rounded-tl-none font-medium'}`}>
                    {msg.text}
                  </div>

                  {msg.action && (
                    <Link
                      href={msg.action.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center px-3 py-2 rounded-xl bg-brand-50 text-brand-700 border border-brand-200 text-xs font-bold hover:bg-brand-100 transition-colors"
                    >
                      {msg.action.label}
                    </Link>
                  )}

                  {/* Medicine Cards rendering */}
                  {msg.type === 'medicine' && msg.medicines && (
                    <div className="space-y-3 mt-2 w-full">
                      {msg.medicines.map((med: any) => {
                        const img = getPrimaryMedicineImage(med.images);

                        return (
                          <div key={med.id} className="bg-white border border-slate-200 rounded-xl p-3 shadow-sm flex flex-col gap-3 w-[260px] sm:w-[280px]">
                            <div className="flex gap-3 items-start">
                              <img src={img} alt={med.name} onError={handleMedicineImageError} className="w-16 h-16 object-contain rounded-lg border border-slate-100 bg-white" />
                              <div className="flex-1">
                                <h4 className="font-bold text-slate-900 text-sm leading-tight">{med.name}</h4>
                                <p className="text-xs text-slate-500 line-clamp-1 mt-0.5">{med.composition || med.manufacturer || 'General Medicine'}</p>
                                <p className="text-[10px] text-slate-400 mt-1 uppercase font-bold tracking-wider">{med.packSize || '1 Pack'}</p>
                              </div>
                            </div>

                            <div className="flex items-center justify-between border-t border-slate-100 pt-2">
                              <div>
                                <p className="text-[10px] text-slate-400 line-through">₹{formatCurrency(Number(med.price))}</p>
                                <p className="text-sm font-black text-brand-600">₹{formatCurrency(Number(med.discountPrice || med.price))}</p>
                              </div>

                              {addedItems[med.id] ? (
                                <Link href="/cart" onClick={() => { setIsOpen(false); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="px-3 py-1.5 bg-emerald-50 text-emerald-600 border border-emerald-200 text-xs font-bold rounded-lg hover:bg-emerald-100 transition-colors flex items-center gap-1">
                                  <CheckCircle className="w-3 h-3" /> Check Cart
                                </Link>
                              ) : (
                                <button
                                  onClick={() => handleAddToCart(med)}
                                  className="px-4 py-1.5 bg-slate-900 text-white text-xs font-bold rounded-lg hover:bg-brand-600 transition-colors flex items-center gap-1 shadow-sm"
                                >
                                  <ShoppingCart className="w-3 h-3" /> Add
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ))}

            {isLoading && (
              <div className="flex gap-3">
                <div className="w-8 h-8 rounded-full bg-brand-100 text-brand-600 flex items-center justify-center">
                  <Bot className="w-4 h-4" />
                </div>
                <div className="p-4 rounded-2xl rounded-tl-none bg-white border border-slate-200 shadow-sm flex items-center gap-1">
                  <div className="w-2 h-2 bg-slate-300 rounded-full animate-bounce"></div>
                  <div className="w-2 h-2 bg-slate-300 rounded-full animate-bounce" style={{ animationDelay: '0.2s' }}></div>
                  <div className="w-2 h-2 bg-slate-300 rounded-full animate-bounce" style={{ animationDelay: '0.4s' }}></div>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Input Area */}
          <div className="p-3 bg-white border-t border-slate-100">
            <form onSubmit={handleSend} className="flex gap-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about an order, delivery or medicine..."
                className="flex-1 px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-200 transition-all text-sm font-medium text-slate-700"
                disabled={isLoading}
              />
              <button
                type="submit"
                disabled={isLoading || !input.trim()}
                className="p-3 bg-brand-600 text-white rounded-xl hover:bg-brand-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
        )}

        {/* Chatbot Toggle Button */}
        <button
          onClick={() => setIsOpen(!isOpen)}
          aria-label={isOpen ? 'Close chat' : 'Open DoseBot assistant'}
          className={`pointer-events-auto relative flex items-center justify-center rounded-full shadow-2xl transition-all duration-300 hover:scale-110 focus:outline-none ${isOpen
              ? 'bg-slate-800 text-white p-3.5 sm:p-4'
              : 'bg-gradient-to-tr from-brand-600 via-brand-500 to-indigo-500 text-white p-3.5 sm:p-4 shadow-brand-500/40'
            }`}
        >
          {isOpen ? <X className="w-5 h-5 sm:w-6 sm:h-6" /> : <Bot className="w-6 h-6 sm:w-7 sm:h-7" />}
          {!isOpen && (
            <span className="absolute top-0 right-0 flex h-3.5 w-3.5 sm:h-4 sm:w-4">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-full w-full bg-rose-500 border-2 border-white"></span>
            </span>
          )}
        </button>

        {/* Floating WhatsApp Button (Below Chatbot) */}
        <a
          href="https://api.whatsapp.com/send/?phone=919315200190&text=Hi,%20I%20would%20like%20to%20order%20medicines."
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Order medicines on WhatsApp"
          title="Order on WhatsApp"
          className="pointer-events-auto flex items-center justify-center bg-[#25D366] hover:bg-[#1ebe5d] text-white p-3.5 sm:p-4 rounded-full shadow-2xl shadow-emerald-600/35 border border-white/30 transition-all duration-300 hover:scale-110"
        >
          <svg className="w-6 h-6 sm:w-7 sm:h-7 shrink-0" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" /></svg>
        </a>
      </div>
    </>
  );
}
