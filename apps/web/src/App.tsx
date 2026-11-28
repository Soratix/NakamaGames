import { BrowserRouter, Route, Routes } from "react-router";
import { AuthProvider } from "./auth/AuthContext";
import { Layout } from "./components/Layout";
import { SocketConnector } from "./realtime/SocketConnector";
import { HomePage } from "./pages/HomePage";
import { AccountPage } from "./pages/AccountPage";
import { PrivacyPage } from "./pages/PrivacyPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { RoomPage } from "./pages/room/RoomPage";
import { QuestionsPage } from "./pages/admin/QuestionsPage";
import { CardsPage } from "./pages/admin/CardsPage";
import { CategoriesPage } from "./pages/admin/CategoriesPage";
import { TagsPage } from "./pages/admin/TagsPage";
import { SortsPage } from "./pages/admin/SortsPage";
import { EstimatesPage } from "./pages/admin/EstimatesPage";
import { UndercoverPage } from "./pages/admin/UndercoverPage";
import { BluffPage } from "./pages/admin/BluffPage";

export function App() {
  return (
    <AuthProvider>
      <SocketConnector />
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<HomePage />} />
            <Route path="salon/:code" element={<RoomPage />} />
            <Route path="compte" element={<AccountPage />} />
            <Route path="admin/questions" element={<QuestionsPage />} />
            <Route path="admin/fiches" element={<CardsPage />} />
            <Route path="admin/categories" element={<CategoriesPage />} />
            <Route path="admin/tags" element={<TagsPage />} />
            <Route path="admin/tri" element={<SortsPage />} />
            <Route path="admin/estimation" element={<EstimatesPage />} />
            <Route path="admin/undercover" element={<UndercoverPage />} />
            <Route path="admin/bluff" element={<BluffPage />} />
            <Route path="confidentialite" element={<PrivacyPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
