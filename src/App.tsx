import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider } from './context/AppContext';
import { PublicLayout } from './components/PublicLayout';
import { HomePage } from './pages/HomePage';
import { MenuPage } from './pages/MenuPage';
import { StoryPage } from './pages/StoryPage';
import { GalleryPage } from './pages/GalleryPage';
import { ReviewsPage } from './pages/ReviewsPage';
import { ContactPage, ReservePage } from './pages/ContactAndReservePages';
import { TableOrderPage } from './pages/TableOrderPage';
import { AdminPortal } from './pages/admin/AdminPortal';
import { StaffPortal } from './pages/staff/StaffPortal';

export default function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <Routes>
          <Route
            path="/"
            element={
              <PublicLayout>
                <HomePage />
              </PublicLayout>
            }
          />
          <Route
            path="/menu"
            element={
              <PublicLayout>
                <MenuPage />
              </PublicLayout>
            }
          />
          <Route
            path="/story"
            element={
              <PublicLayout>
                <StoryPage />
              </PublicLayout>
            }
          />
          <Route
            path="/gallery"
            element={
              <PublicLayout>
                <GalleryPage />
              </PublicLayout>
            }
          />
          <Route
            path="/reviews"
            element={
              <PublicLayout>
                <ReviewsPage />
              </PublicLayout>
            }
          />
          <Route
            path="/contact"
            element={
              <PublicLayout>
                <ContactPage />
              </PublicLayout>
            }
          />
          <Route
            path="/reserve"
            element={
              <PublicLayout>
                <ReservePage />
              </PublicLayout>
            }
          />
          <Route path="/table/:token" element={<TableOrderPage />} />
          <Route path="/admin" element={<AdminPortal />} />
          <Route path="/staff" element={<StaffPortal />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AppProvider>
  );
}
