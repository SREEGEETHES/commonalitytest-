import { GameSimulator } from './components/GameSimulator';

export default function App() {
  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 flex flex-col font-sans selection:bg-orange-vibrant/20 selection:text-orange-vibrant">

      {/* Main container — GameSimulator has its own header/nav */}
      <main className="flex-1 max-w-4xl w-full mx-auto p-4 md:p-6 flex flex-col">
        <GameSimulator />
      </main>

      {/* Footer */}
      <footer className="py-5 px-6 text-center text-slate-400 text-xs">
        <span>© {new Date().getFullYear()} Commonality Test — Real-time team icebreaker</span>
      </footer>

    </div>
  );
}
