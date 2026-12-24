import React from 'react';
import { Home, Search, Library, PlusCircle } from 'lucide-react';

export default function MobileBottomNav({
  currentView,
  setCurrentView,
  selectedPlaylistId,
  setSelectedPlaylistId,
  onOpenImportModal,
}) {
  const items = [
    {
      id: 'discover',
      label: 'Beranda',
      icon: Home,
      isActive: currentView === 'discover' && !selectedPlaylistId,
      onClick: () => {
        setCurrentView('discover');
        setSelectedPlaylistId(null);
      },
    },
    {
      id: 'search',
      label: 'Cari',
      icon: Search,
      isActive: currentView === 'search' && !selectedPlaylistId,
      onClick: () => {
        setCurrentView('search');
        setSelectedPlaylistId(null);
      },
    },
    {
      id: 'liked',
      label: 'Koleksi',
      icon: Library,
      isActive: currentView === 'liked' || Boolean(selectedPlaylistId),
      onClick: () => {
        setCurrentView('liked');
        setSelectedPlaylistId(null);
      },
    },
    {
      id: 'import',
      label: 'Import',
      icon: PlusCircle,
      isActive: false,
      accent: true,
      onClick: onOpenImportModal,
    },
  ];

  return (
    <nav className="md:hidden fixed bottom-0 left-0 right-0 min-h-[60px] pb-[env(safe-area-inset-bottom,0px)] bg-black/92 backdrop-blur-2xl border-t border-white/10 flex items-center justify-around z-40 px-2 select-none">
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <button
            key={item.id}
            onClick={item.onClick}
            className={`relative flex flex-col items-center justify-center flex-1 py-1.5 min-h-[56px] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              item.isActive
                ? 'text-[#3B82F6]'
                : item.accent
                ? 'text-[#b3b3b3] hover:text-[#3B82F6]'
                : 'text-[#b3b3b3] hover:text-white'
            }`}
          >
            <div
              className={`px-4 py-1 rounded-full transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                item.isActive ? 'bg-[#3B82F6]/15 scale-105' : 'bg-transparent scale-100'
              }`}
            >
              <Icon className={`w-5 h-5 ${item.accent ? 'text-[#3B82F6]' : ''}`} />
            </div>
            <span className={`text-[10px] mt-0.5 transition-all ${item.isActive ? 'font-extrabold' : 'font-semibold'}`}>
              {item.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
