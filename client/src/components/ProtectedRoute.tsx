import { useEffect } from 'react';
import { useLocation } from 'wouter';
import { useAuth } from '@/context/AuthContext';
import AccessDenied from '@/pages/AccessDenied';
import { getMenuKeysForRoutePath } from '@shared/menu-links';

interface ProtectedRouteProps {
  children: React.ReactNode;
  /** Allow access even when forcePasswordChange is set (change-password page). */
  allowForcePasswordChange?: boolean;
  /** Allow access when Active Login Location selection is still required. */
  allowLocationSelection?: boolean;
}

export function ProtectedRoute({
  children,
  allowForcePasswordChange = false,
  allowLocationSelection = false,
}: ProtectedRouteProps) {
  const { isAuthenticated, isLoading, user, canAccessMenu, canMenuAction } = useAuth();
  const [location, setLocation] = useLocation();

  const mustChangePassword =
    Boolean(user?.forcePasswordChange) &&
    !user?.isAdmin &&
    !(user?.roles ?? []).some((r) => r.tier === 'ADMIN');

  const mustSelectLocation =
    Boolean(user?.needsLocationSelection) &&
    !user?.isAdmin &&
    !(user?.roles ?? []).some((r) => r.tier === 'ADMIN');

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      setLocation('/');
      return;
    }
    if (
      !isLoading &&
      isAuthenticated &&
      mustChangePassword &&
      !allowForcePasswordChange &&
      location !== '/change-password'
    ) {
      setLocation('/change-password');
      return;
    }
    if (
      !isLoading &&
      isAuthenticated &&
      !mustChangePassword &&
      mustSelectLocation &&
      !allowLocationSelection &&
      location !== '/select-location'
    ) {
      setLocation('/select-location');
    }
  }, [
    isAuthenticated,
    isLoading,
    setLocation,
    mustChangePassword,
    allowForcePasswordChange,
    mustSelectLocation,
    allowLocationSelection,
    location,
  ]);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4" />
          <p className="text-muted-foreground">Loading...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4" />
          <p className="text-muted-foreground">Redirecting to login...</p>
        </div>
      </div>
    );
  }

  if (mustChangePassword && !allowForcePasswordChange) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4" />
          <p className="text-muted-foreground">Redirecting to change password...</p>
        </div>
      </div>
    );
  }

  if (mustSelectLocation && !allowLocationSelection) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4" />
          <p className="text-muted-foreground">Redirecting to location selection...</p>
        </div>
      </div>
    );
  }

  // M-10 Direct URL Access Enforcement:
  // If menu-level permissions are active and this URL maps to controlled menu link(s),
  // require Menu Access AND Read (or Create/Update for dedicated creation/action routes).
  const isAdmin = Boolean(user?.isAdmin) || Boolean((user?.roles ?? []).some((r) => r.tier === 'ADMIN'));
  if (!isAdmin && user?.menuPermissionsActive) {
    const matchedMenuKeys = getMenuKeysForRoutePath(location);
    if (matchedMenuKeys.length > 0) {
      const hasMenu = matchedMenuKeys.some((k) => canAccessMenu(k));
      const hasRead = matchedMenuKeys.some((k) => canMenuAction(k, 'Read'));
      const isActionEntryRoute =
        location.endsWith('/new') ||
        location.endsWith('/create') ||
        location.endsWith('/import') ||
        location.endsWith('/deposit-entry') ||
        location.endsWith('/approvals');
      const hasEntryAction =
        isActionEntryRoute &&
        matchedMenuKeys.some((k) => canMenuAction(k, 'Create') || canMenuAction(k, 'Update') || canMenuAction(k, 'Approve'));
      if (!hasMenu || (!hasRead && !hasEntryAction)) {
        return <AccessDenied />;
      }
    }
  }

  return <>{children}</>;
}
