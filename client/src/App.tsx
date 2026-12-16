import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch, useLocation } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import { LocaleProvider } from "./contexts/LocaleContext";
import { lazy, Suspense, useEffect } from "react";
import { trackSpaPageView } from "@/lib/analytics";
import LocaleHeadTags from "@/components/LocaleHeadTags";

const Home = lazy(() => import("./pages/Home"));
const CountryPage = lazy(() => import("./pages/CountryPage"));
const RegionPage = lazy(() => import("./pages/RegionPage"));
const PhrasePage = lazy(() => import("./pages/PhrasePage"));
const RankingsPage = lazy(() => import("./pages/RankingsPage"));
const AboutPage = lazy(() => import("./pages/AboutPage"));
const BlogPage = lazy(() => import("./pages/BlogPage"));
const BlogPostPage = lazy(() => import("./pages/BlogPostPage"));
const CommunityPage = lazy(() => import("./pages/CommunityPage"));
const DashboardPage = lazy(() => import("./pages/DashboardPage"));
const BuyBookPage = lazy(() => import("./pages/BuyBookPage"));
const HiddenRegisterPage = lazy(() => import("./pages/HiddenRegisterPage"));
const AdminNewsletterPage = lazy(() => import("./pages/AdminNewsletterPage"));
const SubscribeConfirmedPage = lazy(() => import("./pages/SubscribeConfirmedPage"));
const GoBookPage = lazy(() => import("./pages/GoBookPage"));

function LoadingFallback() {
  return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="text-center">
        <div className="inline-block w-12 h-12 border-4 border-pop-pink border-t-transparent rounded-full animate-spin mb-4" />
        <p className="font-display text-2xl text-pop-pink">Loading...</p>
      </div>
    </div>
  );
}

/** Keep GA4 page_path in sync with wouter SPA navigations. */
function GaSpaPageTracker() {
  const [location] = useLocation();
  useEffect(() => {
    trackSpaPageView(location.split("?")[0] || location);
  }, [location]);
  return null;
}

function Router() {
  return (
    <>
      <GaSpaPageTracker />
      <LocaleHeadTags />
      <Suspense fallback={<LoadingFallback />}>
      <Switch>
        {/* English (default) routes */}
        <Route path="/" component={Home} />
        <Route path="/country/:slug" component={CountryPage} />
        <Route path="/region/:slug" component={RegionPage} />
        <Route path="/phrase/:id" component={PhrasePage} />
        <Route path="/rankings" component={RankingsPage} />
        <Route path="/rankings/:category" component={RankingsPage} />
        <Route path="/about" component={AboutPage} />
        <Route path="/blog" component={BlogPage} />
        <Route path="/blog/:slug" component={BlogPostPage} />
        <Route path="/community" component={CommunityPage} />
        <Route path="/dashboard" component={DashboardPage} />
        <Route path="/get-the-book" component={BuyBookPage} />
        <Route path="/book-activate" component={HiddenRegisterPage} />
        <Route path="/admin/newsletter" component={AdminNewsletterPage} />
        <Route path="/subscribe/confirmed" component={SubscribeConfirmedPage} />
        <Route path="/go/book" component={GoBookPage} />

        {/* Chinese (zh-tw) routes */}
        <Route path="/zh-tw" component={Home} />
        <Route path="/zh-tw/country/:slug" component={CountryPage} />
        <Route path="/zh-tw/region/:slug" component={RegionPage} />
        <Route path="/zh-tw/phrase/:id" component={PhrasePage} />
        <Route path="/zh-tw/rankings" component={RankingsPage} />
        <Route path="/zh-tw/rankings/:category" component={RankingsPage} />
        <Route path="/zh-tw/about" component={AboutPage} />
        <Route path="/zh-tw/blog" component={BlogPage} />
        <Route path="/zh-tw/blog/:slug" component={BlogPostPage} />
        <Route path="/zh-tw/community" component={CommunityPage} />
        <Route path="/zh-tw/dashboard" component={DashboardPage} />
        <Route path="/zh-tw/get-the-book" component={BuyBookPage} />
        <Route path="/zh-tw/subscribe/confirmed" component={SubscribeConfirmedPage} />
        <Route path="/zh-tw/go/book" component={GoBookPage} />

        {/* Spanish (es) routes — blog pilot + minimal site chrome */}
        <Route path="/es" component={Home} />
        <Route path="/es/country/:slug" component={CountryPage} />
        <Route path="/es/region/:slug" component={RegionPage} />
        <Route path="/es/phrase/:id" component={PhrasePage} />
        <Route path="/es/rankings" component={RankingsPage} />
        <Route path="/es/rankings/:category" component={RankingsPage} />
        <Route path="/es/about" component={AboutPage} />
        <Route path="/es/blog" component={BlogPage} />
        <Route path="/es/blog/:slug" component={BlogPostPage} />
        <Route path="/es/community" component={CommunityPage} />
        <Route path="/es/dashboard" component={DashboardPage} />
        <Route path="/es/get-the-book" component={BuyBookPage} />
        <Route path="/es/subscribe/confirmed" component={SubscribeConfirmedPage} />
        <Route path="/es/go/book" component={GoBookPage} />

        <Route path="/404" component={NotFound} />
        <Route component={NotFound} />
      </Switch>
    </Suspense>
    </>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light">
        <LocaleProvider>
          <TooltipProvider>
            <Toaster />
            <Router />
          </TooltipProvider>
        </LocaleProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
