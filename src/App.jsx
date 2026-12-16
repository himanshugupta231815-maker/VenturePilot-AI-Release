import React, { useEffect, useState } from "react";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import Lenis from "lenis";
import { CursorProvider } from "./components/CustomCursor";
import { AuthProvider } from "./context/AuthContext";
import { Preloader } from "./components/Preloader";
import { Navbar } from "./components/Navbar";
import { Footer } from "./components/Footer";
import { HomePage } from "./pages/HomePage";
import { AboutPage } from "./pages/AboutPage";
import { WorksPage } from "./pages/WorksPage";
import { WorkDetailPage } from "./pages/WorkDetailPage";
import { ServicePage } from "./pages/ServicePage";
import { BlogPage } from "./pages/BlogPage";
import { BlogDetailPage } from "./pages/BlogDetailPage";
import { PlaygroundPage } from "./pages/PlaygroundPage";
import { ContactPage } from "./pages/ContactPage";
import { AuthPage } from "./pages/AuthPage";

function AppShell() {
  const location = useLocation();
  const isContactPage = location.pathname === "/contact";
  const isPlaygroundPage = location.pathname === "/playground";
  const isHomePage = location.pathname === "/";
  const [playPreloader] = useState(true);

  useEffect(() => {
    const lenis = new Lenis({
      duration: 1.15,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
    });

    let rafId;
    function raf(time) {
      lenis.raf(time);
      rafId = requestAnimationFrame(raf);
    }
    rafId = requestAnimationFrame(raf);

    return () => {
      cancelAnimationFrame(rafId);
      lenis.destroy();
    };
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  const handlePreloaderDone = () => {};

  const heroIntroDelay = isHomePage && playPreloader ? 2.4 : 0.05;

  return (
    <AuthProvider>
      <CursorProvider>
      {isHomePage && playPreloader && <Preloader onComplete={handlePreloaderDone} />}
      <Navbar initialDelay={isHomePage && playPreloader ? 2.9 : 0} />
      <main>
        <Routes>
          <Route path="/" element={<HomePage heroDelay={heroIntroDelay} />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/works" element={<WorksPage />} />
          <Route path="/works/:slug" element={<WorkDetailPage />} />
          <Route path="/service" element={<ServicePage />} />
          <Route path="/blog" element={<BlogPage />} />
          <Route path="/blog/:slug" element={<BlogDetailPage />} />
          <Route path="/playground" element={<PlaygroundPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/auth" element={<AuthPage />} />
          <Route path="*" element={<HomePage heroDelay={0.05} />} />
        </Routes>
      </main>
      {!isContactPage && !isPlaygroundPage && <Footer />}
    </CursorProvider>
    </AuthProvider>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppShell />
    </BrowserRouter>
  );
}
