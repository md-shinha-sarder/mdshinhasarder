import { Routes, Route, useLocation } from "react-router-dom";
import { useEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/hooks/useAuth";
import { ThemeProvider } from "@/hooks/useTheme";
import WhatsAppFloat from "@/components/WhatsAppFloat";
import ErrorBoundary from "@/components/ErrorBoundary";
import { initPublicImagesIndex } from "@/lib/mediaUrl";
import Index from "./pages/Index.tsx";
import NotFound from "./pages/NotFound.tsx";
import Auth from "./pages/Auth.tsx";
import PostDetail from "./pages/PostDetail.tsx";
import AllPosts from "./pages/AllPosts.tsx";
import BiographyPage from "./pages/BiographyPage.tsx";
import SongsPage from "./pages/SongsPage.tsx";
import BooksPage from "./pages/BooksPage.tsx";
import GalleryPage from "./pages/GalleryPage.tsx";
import PublicationsPage from "./pages/PublicationsPage.tsx";
import SkillsPage from "./pages/SkillsPage.tsx";
import ProjectsPage from "./pages/ProjectsPage.tsx";
import PageDispatcher from "./pages/PageDispatcher.tsx";
import AdminLayout from "./components/admin/AdminLayout.tsx";
import Dashboard from "./pages/admin/Dashboard.tsx";
import PagesAdmin from "./pages/admin/PagesAdmin.tsx";
import PostsAdmin from "./pages/admin/PostsAdmin.tsx";
import MediaAdmin from "./pages/admin/MediaAdmin.tsx";
import SeoAdmin from "./pages/admin/SeoAdmin.tsx";
import ThemeAdmin from "./pages/admin/ThemeAdmin.tsx";
import NewsCheckAdmin from "./pages/admin/NewsCheckAdmin.tsx";
import TechVersionAdmin from "./pages/admin/TechVersionAdmin.tsx";
import SongsAdmin from "./pages/admin/SongsAdmin.tsx";
import BooksAdmin from "./pages/admin/BooksAdmin.tsx";
import ProfileAdmin from "./pages/admin/ProfileAdmin.tsx";
import CommentsAdmin from "./pages/admin/CommentsAdmin.tsx";
import EarningsAdmin from "./pages/admin/EarningsAdmin.tsx";
import MediaRedirect from "./pages/MediaRedirect.tsx";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

const ScrollToTop = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [pathname]);
  return null;
};

const AppRoutes = () => {
  const { pathname } = useLocation();
  const showFloat = !pathname.startsWith("/admin") && !pathname.startsWith("/auth");

  useEffect(() => {
    void initPublicImagesIndex();
  }, []);

  return (
    <>
      <ScrollToTop />
      <Routes>
        {/* Clean Standard Routes */}
        <Route path="/" element={<Index />} />
        <Route path="/biography" element={<BiographyPage />} />
        <Route path="/about" element={<BiographyPage />} />
        <Route path="/skills" element={<SkillsPage />} />
        <Route path="/projects" element={<ProjectsPage />} />
        <Route path="/songs" element={<SongsPage />} />
        <Route path="/music" element={<SongsPage />} />
        <Route path="/books" element={<BooksPage />} />
        <Route path="/gallery" element={<GalleryPage />} />
        <Route path="/publications" element={<PublicationsPage />} />
        <Route path="/publication" element={<PublicationsPage />} />
        <Route path="/posts" element={<AllPosts />} />
        <Route path="/blog" element={<AllPosts />} />

        {/* Blogger-Style /p/*.html Direct Page Routes */}
        <Route path="/p/biography.html" element={<BiographyPage />} />
        <Route path="/p/about.html" element={<BiographyPage />} />
        <Route path="/p/skills.html" element={<SkillsPage />} />
        <Route path="/p/projects.html" element={<ProjectsPage />} />
        <Route path="/p/songs.html" element={<SongsPage />} />
        <Route path="/p/music.html" element={<SongsPage />} />
        <Route path="/p/books.html" element={<BooksPage />} />
        <Route path="/p/gallery.html" element={<GalleryPage />} />
        <Route path="/p/publications.html" element={<PublicationsPage />} />
        <Route path="/p/publication.html" element={<PublicationsPage />} />
        <Route path="/p/posts.html" element={<AllPosts />} />
        <Route path="/p/blog.html" element={<AllPosts />} />

        {/* Dynamic Dispatcher for any /p/:slug with or without .html extension */}
        <Route path="/p/:slug" element={<PageDispatcher />} />
        <Route path="/post/:slug" element={<PostDetail />} />
        <Route path="/article/:slug" element={<PostDetail />} />
        <Route path="/:year/:month/:slug" element={<PostDetail />} />
        {/* Domain Media & Cloudinary Redirect Routes */}
        <Route path="/media/:slug" element={<MediaRedirect />} />
        <Route path="/media/*" element={<MediaRedirect />} />
        <Route path="/images/:slug" element={<MediaRedirect />} />
        <Route path="/images/*" element={<MediaRedirect />} />
        <Route path="/cld/:slug" element={<MediaRedirect />} />
        <Route path="/cld/*" element={<MediaRedirect />} />

        <Route path="/auth" element={<Auth />} />
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<PostsAdmin />} />
          <Route path="posts" element={<PostsAdmin />} />
          <Route path="post" element={<PostsAdmin />} />
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="stats" element={<Dashboard />} />
          <Route path="comments" element={<CommentsAdmin />} />
          <Route path="earnings" element={<EarningsAdmin />} />
          <Route path="pages" element={<PagesAdmin />} />
          <Route path="page" element={<PagesAdmin />} />
          <Route path="profile-data" element={<ProfileAdmin />} />
          <Route path="layout" element={<ProfileAdmin />} />
          <Route path="theme" element={<ThemeAdmin />} />
          <Route path="seo" element={<SeoAdmin />} />
          <Route path="settings" element={<SeoAdmin />} />
          <Route path="tech-version" element={<TechVersionAdmin />} />
          <Route path="reading-list" element={<TechVersionAdmin />} />
          <Route path="songs" element={<SongsAdmin />} />
          <Route path="music" element={<SongsAdmin />} />
          <Route path="books" element={<BooksAdmin />} />
          <Route path="media" element={<MediaAdmin />} />
          <Route path="news-check" element={<NewsCheckAdmin />} />
          <Route path="*" element={<Dashboard />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
      {showFloat && <WhatsAppFloat />}
    </>
  );
};

const App = () => (
  <HelmetProvider>
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <ThemeProvider>
            <Toaster />
            <Sonner />
            <BrowserRouter>
              <AuthProvider>
                <AppRoutes />
              </AuthProvider>
            </BrowserRouter>
          </ThemeProvider>
        </TooltipProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  </HelmetProvider>
);

export default App;
