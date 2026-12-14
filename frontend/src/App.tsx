import { AnimatePresence, motion } from "framer-motion";
import Dashboard from "./pages/Dashboard";
import EventManager from "./pages/EventManager";
import { ToastProvider } from "./components/ui/Toast";
import { useUIStore } from "./stores/ui-store";

export default function App() {
  const view = useUIStore((s) => s.view);
  const setView = useUIStore((s) => s.setView);

  return (
    <ToastProvider>
      <AnimatePresence mode="wait">
        {view === "dashboard" ? (
          <motion.div
            key="dashboard"
            className="h-full min-h-0"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          >
            <Dashboard onOpenEvents={() => setView("events")} />
          </motion.div>
        ) : (
          <motion.div
            key="events"
            className="h-full min-h-0"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          >
            <EventManager onBack={() => setView("dashboard")} />
          </motion.div>
        )}
      </AnimatePresence>
    </ToastProvider>
  );
}
