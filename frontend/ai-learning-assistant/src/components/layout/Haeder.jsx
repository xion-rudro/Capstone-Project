import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import useAuth from '../../context/useAuth';
import { Menu, PenLine, User } from 'lucide-react';

const getPageTitle = (pathname) => {
  if (pathname === '/dashboard') return 'Study desk';
  if (pathname === '/documents') return 'Learning library';
  if (pathname.startsWith('/documents/')) return pathname.includes('/flashcards') ? 'Flashcard practice' : 'Study document';
  if (pathname.startsWith('/flashcards')) return 'Flashcards';
  if (pathname.startsWith('/study-plan')) return 'Study plan';
  if (pathname.startsWith('/mastery')) return 'Review recommendations';
  if (pathname.startsWith('/notes')) return 'Notes & bookmarks';
  if (pathname.startsWith('/whiteboard')) return 'Whiteboard';
  if (pathname.startsWith('/quizzes')) return pathname.endsWith('/results') ? 'Quiz results' : 'Quiz practice';
  if (pathname.startsWith('/profile')) return 'Your profile';
  return 'AI Learning Assistant';
};

const Header = ({ toggleSidebar }) => {
  const { user } = useAuth();
  const { pathname } = useLocation();

  return (
    <header className="sticky top-0 z-30 w-full border-b border-slate-200 bg-white/95 shadow-[0_3px_18px_rgba(20,45,64,0.035)] backdrop-blur-lg">
      <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6">
        <button
          type="button"
          onClick={toggleSidebar}
          className="rounded-lg p-2 text-slate-600 transition-colors hover:bg-slate-100 md:hidden"
          aria-label="Open navigation menu"
        >
          <Menu size={21} />
        </button>

        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-[#20394c] sm:text-base">{getPageTitle(pathname)}</p>
          <p className="hidden text-[11px] text-slate-400 sm:block">Your materials, practice, and progress in one place</p>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <Link to="/whiteboard" className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-600 transition hover:border-teal-300 hover:bg-teal-50 hover:text-teal-800" aria-label="Open quick notes">
            <PenLine size={16} /> <span className="hidden sm:inline">Quick note</span>
          </Link>
          <Link to="/profile" className="flex min-w-0 items-center gap-2 rounded-xl py-1 pl-1 pr-2 transition hover:bg-slate-50 sm:gap-3 sm:pl-3 sm:pr-3" aria-label="Open profile">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#e7f6f2] text-[#14866f]"><User size={17} strokeWidth={2.4} /></span>
            <span className="hidden min-w-0 sm:block"><span className="block max-w-36 truncate text-xs font-bold text-slate-700">{user?.username || 'Learner'}</span><span className="block max-w-36 truncate text-[10px] text-slate-400">{user?.email || 'Your learning account'}</span></span>
          </Link>
        </div>
      </div>
    </header>
  );
};

export default Header;
