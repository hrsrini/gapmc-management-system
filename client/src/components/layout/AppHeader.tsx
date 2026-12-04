import { useState, useRef, useEffect } from 'react';
import { Link } from 'wouter';
import { useQuery } from '@tanstack/react-query';
import { useAuth, type LoginLocationOption } from '@/context/AuthContext';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { useToast } from '@/hooks/use-toast';
import { Bell, LogOut, ChevronRight, User, RotateCcw, MapPin, Loader2 } from 'lucide-react';
import type { ActivityLog } from '@shared/schema';
import { formatDisplayDateTime } from '@/lib/dateFormat';

const NOTIFICATIONS_READ_KEY = 'gapmc_notifications_read_before';

function getReadBefore(): number {
  try {
    const s = sessionStorage.getItem(NOTIFICATIONS_READ_KEY);
    return s ? parseInt(s, 10) : 0;
  } catch {
    return 0;
  }
}

function setReadBeforeStorage(ts: number): void {
  try {
    sessionStorage.setItem(NOTIFICATIONS_READ_KEY, String(ts));
  } catch {}
}

interface AppHeaderProps {
  breadcrumbs?: { label: string; href?: string }[];
}

export function AppHeader({ breadcrumbs = [] }: AppHeaderProps) {
  const { user, logout, setActiveLoginLocation } = useAuth();
  const { toast } = useToast();
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [switchOpen, setSwitchOpen] = useState(false);
  const [switchLocations, setSwitchLocations] = useState<LoginLocationOption[]>([]);
  const [switchSelected, setSwitchSelected] = useState('');
  const [switchLoading, setSwitchLoading] = useState(false);
  const [switchSubmitting, setSwitchSubmitting] = useState(false);
  const [openDraftCount, setOpenDraftCount] = useState(0);
  const readBeforeRef = useRef(getReadBefore());
  const [, setNotifyUpdate] = useState(0);

  const { data: notifications = [] } = useQuery<ActivityLog[]>({
    queryKey: ['/api/activity'],
  });
  const recentNotifications = notifications.slice(0, 5);
  const latestTimestamp =
    recentNotifications.length > 0 && recentNotifications[0].timestamp
      ? new Date(recentNotifications[0].timestamp).getTime()
      : 0;
  const hasUnread = latestTimestamp > readBeforeRef.current;

  useEffect(() => {
    if (notificationsOpen) {
      const readBefore = Math.max(latestTimestamp, Date.now());
      setReadBeforeStorage(readBefore);
      readBeforeRef.current = readBefore;
      setNotifyUpdate((n) => n + 1);
    }
  }, [notificationsOpen, latestTimestamp]);

  const markAllAsUnread = () => {
    setReadBeforeStorage(0);
    readBeforeRef.current = 0;
    setNotifyUpdate((n) => n + 1);
    setNotificationsOpen(false);
  };

  const activeLoc = user?.activeLoginLocation;
  const canSwitchLocation =
    !user?.isAdmin &&
    !(user?.roles ?? []).some((r) => r.tier === 'ADMIN') &&
    (user?.availableLocations?.length ?? 0) > 1;

  async function openSwitchDialog() {
    setSwitchOpen(true);
    setSwitchLoading(true);
    setOpenDraftCount(0);
    setSwitchSelected(user?.activeLoginLocationId ?? '');
    try {
      const [locRes, draftRes] = await Promise.all([
        fetch('/api/auth/locations', { credentials: 'include' }),
        fetch('/api/ioms/market/transaction-wizard?status=Draft&limit=50', { credentials: 'include' }).catch(
          () => null,
        ),
      ]);
      if (locRes.ok) {
        const data = (await locRes.json()) as { locations?: LoginLocationOption[] };
        const list = Array.isArray(data.locations) ? data.locations : [];
        setSwitchLocations(list);
        if (!switchSelected && list[0]?.id) setSwitchSelected(list[0].id);
      }
      if (draftRes && draftRes.ok) {
        const draftData = await draftRes.json().catch(() => null);
        const rows = Array.isArray(draftData)
          ? draftData
          : Array.isArray(draftData?.items)
            ? draftData.items
            : Array.isArray(draftData?.transactions)
              ? draftData.transactions
              : [];
        setOpenDraftCount(rows.length);
      }
    } catch {
      /* ignore */
    } finally {
      setSwitchLoading(false);
    }
  }

  async function confirmSwitch() {
    if (!switchSelected || switchSelected === user?.activeLoginLocationId) {
      setSwitchOpen(false);
      return;
    }
    setSwitchSubmitting(true);
    try {
      const result = await setActiveLoginLocation(switchSelected);
      if (!result.ok) {
        toast({
          title: 'Switch failed',
          description: result.error ?? 'Could not switch Active Login Location',
          variant: 'destructive',
        });
        return;
      }
      toast({
        title: 'Location switched',
        description:
          result.message ??
          'Active Login Location updated. Incomplete drafts remain under their original location.',
      });
      setSwitchOpen(false);
      // Refresh scoped data after location change.
      window.location.reload();
    } finally {
      setSwitchSubmitting(false);
    }
  }

  const initials = user?.name
    ? user.name
        .trim()
        .split(/\s+/)
        .map((w) => w[0])
        .slice(0, 2)
        .join('')
        .toUpperCase() || '?'
    : '?';

  return (
    <header className="flex items-center justify-between h-16 px-4 border-b bg-card">
      <div className="flex items-center gap-4 min-w-0">
        <SidebarTrigger data-testid="button-sidebar-toggle" />
        <nav className="flex items-center gap-1 text-sm min-w-0">
          {breadcrumbs.map((crumb, index) => (
            <div key={index} className="flex items-center gap-1 min-w-0">
              {index > 0 && <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />}
              {crumb.href ? (
                <Link href={crumb.href} className="text-muted-foreground hover:text-foreground truncate">
                  {crumb.label}
                </Link>
              ) : (
                <span className="text-foreground font-medium truncate">{crumb.label}</span>
              )}
            </div>
          ))}
        </nav>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        {activeLoc ? (
          <div className="hidden md:flex items-center gap-2 text-xs text-muted-foreground max-w-[14rem]">
            <MapPin className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate" title={`${activeLoc.name} (${activeLoc.type})`}>
              {activeLoc.name}
              {activeLoc.code ? ` · ${activeLoc.code}` : ''}
            </span>
          </div>
        ) : null}

        {canSwitchLocation ? (
          <Button
            variant="outline"
            size="sm"
            className="hidden sm:inline-flex"
            onClick={() => void openSwitchDialog()}
            data-testid="button-switch-location"
          >
            Switch location
          </Button>
        ) : null}

        <DropdownMenu open={notificationsOpen} onOpenChange={setNotificationsOpen}>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="relative" data-testid="button-notifications" aria-label="Notifications">
              <Bell className="h-5 w-5" />
              {hasUnread && (
                <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-destructive" aria-hidden />
              )}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-80">
            <DropdownMenuLabel>Notifications</DropdownMenuLabel>
            {recentNotifications.length > 0 && (
              <>
                <DropdownMenuItem
                  onClick={markAllAsUnread}
                  className="cursor-pointer text-muted-foreground"
                  data-testid="menu-mark-all-unread"
                >
                  <RotateCcw className="h-4 w-4 mr-2" />
                  Mark all as unread
                </DropdownMenuItem>
                <DropdownMenuSeparator />
              </>
            )}
            {recentNotifications.length === 0 ? (
              <div className="py-6 text-center text-sm text-muted-foreground">
                No new notifications
              </div>
            ) : (
              recentNotifications.map((log) => (
                <DropdownMenuItem key={log.id} className="flex flex-col items-start gap-0.5 py-3 cursor-default">
                  <span className="font-medium text-sm">{log.action}</span>
                  <span className="text-xs text-muted-foreground">{log.module} · {log.user}</span>
                  <span className="text-xs text-muted-foreground">
                    {log.timestamp ? formatDisplayDateTime(log.timestamp) : ''}
                  </span>
                </DropdownMenuItem>
              ))
            )}
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="flex items-center gap-2 px-2" data-testid="button-user-menu">
              <Avatar className="h-8 w-8">
                <AvatarFallback className="bg-primary text-primary-foreground text-sm">
                  {initials}
                </AvatarFallback>
              </Avatar>
              <span className="text-sm font-medium hidden sm:inline-block">
                {user?.name ?? user?.email ?? 'User'}
              </span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel className="font-normal">
              <div className="flex flex-col gap-0.5">
                <span className="font-medium">{user?.name ?? 'User'}</span>
                {user?.email && (
                  <span className="text-xs text-muted-foreground font-normal">{user.email}</span>
                )}
                {activeLoc ? (
                  <span className="text-xs text-muted-foreground font-normal">
                    Login: {activeLoc.name}
                  </span>
                ) : null}
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem data-testid="menu-profile">
              <User className="h-4 w-4 mr-2" />
              Profile
            </DropdownMenuItem>
            {canSwitchLocation ? (
              <DropdownMenuItem
                data-testid="menu-switch-location"
                onClick={() => void openSwitchDialog()}
              >
                <MapPin className="h-4 w-4 mr-2" />
                Switch location
              </DropdownMenuItem>
            ) : null}
            {!user?.isAdmin && !user?.roles?.some((r) => r.tier === 'ADMIN') ? (
              <DropdownMenuItem
                data-testid="menu-change-password"
                onClick={() => {
                  window.location.href = '/change-password';
                }}
              >
                Change password
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => void logout()} className="text-destructive" data-testid="menu-logout">
              <LogOut className="h-4 w-4 mr-2" />
              Sign Out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <Dialog open={switchOpen} onOpenChange={setSwitchOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Switch Active Login Location</DialogTitle>
            <DialogDescription>
              Incomplete transactions stay under their original location. Confirm before switching if you
              have drafts in progress.
            </DialogDescription>
          </DialogHeader>
          {switchLoading ? (
            <div className="flex items-center justify-center py-8 text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin mr-2" />
              Loading…
            </div>
          ) : (
            <div className="space-y-3">
              {openDraftCount > 0 ? (
                <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                  You have {openDraftCount} open market draft(s) in the current location scope. They will
                  remain at their original transaction location after switching.
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Switch only when you are ready to operate under a different location for this session.
                </p>
              )}
              <RadioGroup value={switchSelected} onValueChange={setSwitchSelected} className="space-y-2">
                {switchLocations.map((loc) => (
                  <label
                    key={loc.id}
                    htmlFor={`switch-loc-${loc.id}`}
                    className="flex items-start gap-3 rounded-md border p-3 cursor-pointer hover:bg-muted/50 has-[:checked]:border-primary"
                  >
                    <RadioGroupItem value={loc.id} id={`switch-loc-${loc.id}`} className="mt-1" />
                    <div>
                      <Label htmlFor={`switch-loc-${loc.id}`} className="font-medium cursor-pointer">
                        {loc.name}
                        {loc.code ? ` (${loc.code})` : ''}
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        {loc.type} · {loc.assignment}
                      </p>
                    </div>
                  </label>
                ))}
              </RadioGroup>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setSwitchOpen(false)} disabled={switchSubmitting}>
              Cancel
            </Button>
            <Button
              onClick={() => void confirmSwitch()}
              disabled={
                switchSubmitting ||
                switchLoading ||
                !switchSelected ||
                switchSelected === user?.activeLoginLocationId
              }
              data-testid="button-confirm-switch-location"
            >
              {switchSubmitting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Confirm switch
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </header>
  );
}
