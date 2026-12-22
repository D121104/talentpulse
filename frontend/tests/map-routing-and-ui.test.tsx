import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const mockNavigate = vi.fn();

const mockState = vi.hoisted(() => ({
  user: {
    _id: 'cand-1',
    role: 'USER',
    name: 'Nguyễn Văn Talent',
    email: 'talent@talentpulse.vn',
    isPremium: true,
    isVerified: true,
  },
  landingStats: {
    activeJobs: 1040,
    activeCompanies: 52,
    candidates: 24,
  } as { activeJobs: number; activeCompanies: number; candidates: number } | null,
}));

const leafletMock = vi.hoisted(() => {
  const polylineSpy = vi.fn(() => ({ addTo: () => undefined }));
  const layerGroupInstance = { addTo: vi.fn(), remove: vi.fn() };
  const mapInstance = {
    setView: vi.fn(),
    flyTo: vi.fn(),
    panTo: vi.fn(),
    fitBounds: vi.fn(),
    invalidateSize: vi.fn(),
    getZoom: vi.fn(() => 13),
    on: vi.fn(),
    remove: vi.fn(),
  };

  function createMarker() {
    const marker: any = {
      on: vi.fn(),
      bindPopup: vi.fn(),
      setLatLng: vi.fn(),
      setIcon: vi.fn(),
      isPopupOpen: vi.fn(() => false),
      openPopup: vi.fn(),
      remove: vi.fn(),
    };
    marker.addTo = () => marker;
    return marker;
  }

  function createCircle() {
    const circle: any = {
      setLatLng: vi.fn(),
      setRadius: vi.fn(),
    };
    circle.addTo = () => circle;
    return circle;
  }

  return {
    polylineSpy,
    layerGroupInstance,
    mapInstance,
    defaultExport: {
      map: vi.fn(() => mapInstance),
      control: { zoom: vi.fn(() => ({ addTo: vi.fn() })) },
      tileLayer: vi.fn(() => ({ addTo: vi.fn() })),
      divIcon: vi.fn((opts: any) => opts),
      marker: vi.fn(() => createMarker()),
      circle: vi.fn(() => createCircle()),
      polyline: polylineSpy,
      layerGroup: vi.fn(() => layerGroupInstance),
      latLngBounds: vi.fn(() => ({ isValid: () => true })),
    },
  };
});

vi.mock('leaflet', () => ({
  default: leafletMock.defaultExport,
  ...leafletMock.defaultExport,
}));

vi.mock('leaflet/dist/leaflet.css', () => ({}));

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>(
    'react-router-dom',
  );
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: string) => fallback || key,
    i18n: { language: 'vi' },
  }),
}));

vi.mock('framer-motion', () => {
  const createComponent = (tag: keyof HTMLElementTagNameMap) =>
    React.forwardRef<any, any>(({ children, ...props }, ref) => {
      const {
        initial: _i,
        animate: _a,
        exit: _e,
        transition: _tr,
        whileHover: _wh,
        whileTap: _wt,
        style,
        ...rest
      } = props;
      return React.createElement(tag, { ref, style, ...rest }, children);
    });

  return {
    AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    useScroll: () => ({ scrollYProgress: 0 }),
    useTransform: () => 1,
    motion: {
      div: createComponent('div'),
      h1: createComponent('h1'),
      p: createComponent('p'),
      img: createComponent('img'),
      span: createComponent('span'),
    },
  };
});

vi.mock('../src/auth/AuthContext', () => ({
  useAuth: () => ({
    user: mockState.user,
    accessToken: 'token-cand',
    status: 'authenticated',
  }),
}));

vi.mock('../src/context/ThemeContext', () => ({
  useTheme: () => ({
    theme: 'light',
    toggleTheme: vi.fn(),
  }),
}));

vi.mock('../src/lib/landingStats', () => ({
  useLandingStats: () => ({
    stats: mockState.landingStats,
    loading: false,
  }),
  useCountUp: (value: number | null) => value,
}));

vi.mock('../src/lib/geocoding', () => ({
  searchVietnamPlaces: vi.fn().mockResolvedValue([]),
  reverseGeocodePlace: vi.fn().mockResolvedValue('Quận Cầu Giấy, Hà Nội'),
  detectAccurateDeviceLocation: vi.fn(),
  loadSavedMapLocation: vi.fn(() => ({
    lat: 21.0285,
    lon: 105.8542,
    label: 'Quận Hoàn Kiếm, Hà Nội',
    source: 'manual',
    updatedAt: Date.now(),
  })),
  saveMapLocation: vi.fn(),
}));

import HeroSection from '../src/components/landing/HeroSection';
import { DownloadCVModal } from '../src/components/cv/DownloadCVModal';
import { JobLocationSearchModal } from '../src/components/jobs/JobLocationSearchModal';
import {
  formatJobDistanceMeta,
  clusterJobsByLocation,
} from '../src/lib/jobFilters';
import * as jobApi from '../src/lib/jobApi';

describe('Landing stats suffix, standard PDF download, and map routing UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    mockState.landingStats = {
      activeJobs: 1040,
      activeCompanies: 52,
      candidates: 24,
    };
    mockState.user = {
      _id: 'cand-1',
      role: 'USER',
      name: 'Nguyễn Văn Talent',
      email: 'talent@talentpulse.vn',
      isPremium: true,
      isVerified: true,
    };
  });

  it('appends + to HeroSection stat counters and keeps em-dash when unavailable', () => {
    const { rerender } = render(
      <MemoryRouter>
        <HeroSection />
      </MemoryRouter>,
    );

    expect(screen.getByText(/1[.,]040\+/)).toBeTruthy();
    expect(screen.getByText('52+')).toBeTruthy();
    expect(screen.getByText('24+')).toBeTruthy();

    mockState.landingStats = null;
    rerender(
      <MemoryRouter>
        <HeroSection />
      </MemoryRouter>,
    );
    expect(screen.getAllByText('—')).toHaveLength(3);
  });

  it('exports standard non-premium PDF immediately without 3s/5s wait text or delay', async () => {
    mockState.user.isPremium = false;
    mockState.user.isVerified = true;
    const onDownload = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    render(
      <MemoryRouter>
        <DownloadCVModal
          isOpen={true}
          onClose={onClose}
          cv={{ _id: 'cv-1', title: 'CV Frontend' } as any}
          onDownload={onDownload}
          isUserPremium={false}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText('Đã Xác Thực')).toBeTruthy();
    expect(screen.getByText('Tải Miễn Phí')).toBeTruthy();
    expect(screen.getByText('Tải ngay')).toBeTruthy();
    expect(screen.queryByText(/3s/)).toBeNull();
    expect(screen.queryByText(/5s/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Tải Miễn Phí' }));

    await waitFor(() => {
      expect(onDownload).toHaveBeenCalledTimes(1);
      expect(onDownload).toHaveBeenCalledWith(
        expect.objectContaining({ _id: 'cv-1' }),
        false,
      );
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it('formats road distance + ETA and falls back cleanly when straight-line', () => {
    expect(
      formatJobDistanceMeta({
        roadDistanceKm: 5.4,
        durationMinutes: 16,
        distanceKm: 3.1,
      }),
    ).toEqual({
      pinLabel: '5.4 km',
      badgeLabel: '5.4 km · ~16 phút',
      etaLabel: '~16 phút',
      isStraightLine: false,
    });

    expect(
      formatJobDistanceMeta({
        roadDistanceKm: null,
        durationMinutes: null,
        distanceKm: 4.1,
      }),
    ).toEqual({
      pinLabel: '4.1 km',
      badgeLabel: '4.1 km (chim bay)',
      etaLabel: null,
      isStraightLine: true,
    });

    const clusters = clusterJobsByLocation([
      {
        _id: 'j1',
        lat: 21.02,
        lon: 105.8,
        distanceKm: 2.0,
        roadDistanceKm: 3.8,
        durationMinutes: 12,
      },
      {
        _id: 'j2',
        lat: 21.02,
        lon: 105.8,
        distanceKm: 2.0,
        roadDistanceKm: 3.5,
        durationMinutes: 10,
      },
    ]);
    expect(clusters).toHaveLength(1);
    expect(clusters[0].roadDistanceKm).toBe(3.5);
    expect(clusters[0].durationMinutes).toBe(10);
  });

  it('passes mode parameter and fetches/draws real route polyline inside JobLocationSearchModal', async () => {
    const searchSpy = vi.spyOn(jobApi, 'searchJobsByLocationApi').mockResolvedValue({
      meta: {
        current: 1,
        pageSize: 50,
        pages: 1,
        total: 1,
        routing: {
          mode: 'bike',
          provider: 'goong',
          isFallback: false,
        },
      },
      result: [
        {
          _id: 'job-1',
          name: 'Frontend Engineer',
          company: { name: 'TalentPulse Lab' },
          salary: 25000000,
          workingModel: 'Hybrid',
          lat: 21.0173,
          lon: 105.7838,
          distanceKm: 2.4,
          roadDistanceKm: 3.6,
          durationMinutes: 11,
          travelMode: 'bike',
          routingProvider: 'goong',
        },
      ],
    });

    const routeSpy = vi.spyOn(jobApi, 'getMapRouteApi').mockResolvedValue({
      origin: { lat: 21.0285, lon: 105.8542 },
      destination: { lat: 21.0173, lon: 105.7838 },
      mode: 'bike',
      provider: 'goong',
      distanceKm: 3.6,
      roadDistanceKm: 3.6,
      durationMinutes: 11,
      coordinates: [
        [21.0285, 105.8542],
        [21.022, 105.81],
        [21.0173, 105.7838],
      ],
      isFallback: false,
    });

    render(
      <MemoryRouter>
        <JobLocationSearchModal
          isOpen={true}
          onClose={vi.fn()}
          accessToken="token-cand"
        />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(searchSpy).toHaveBeenCalledWith(
        expect.objectContaining({ mode: 'bike', lat: 21.0285, lon: 105.8542 }),
        'token-cand',
      );
      expect(screen.getByText('3.6 km · ~11 phút')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Xem đường đi' }));

    await waitFor(() => {
      expect(routeSpy).toHaveBeenCalledWith(
        {
          originLat: 21.0285,
          originLon: 105.8542,
          destLat: 21.0173,
          destLon: 105.7838,
          mode: 'bike',
        },
        'token-cand',
        expect.any(AbortSignal),
      );
      expect(leafletMock.polylineSpy).toHaveBeenCalled();
      expect(screen.getByText('Lộ trình đi làm dự kiến')).toBeTruthy();
      expect(screen.getByText('Nguồn lộ trình: Goong Maps')).toBeTruthy();
    });

    // Switch mode to Ô tô (car) inside toolbar / banner -> triggers matrix search + route update
    fireEvent.click(screen.getAllByRole('button', { name: 'Ô tô' })[0]);

    await waitFor(() => {
      expect(searchSpy).toHaveBeenCalledWith(
        expect.objectContaining({ mode: 'car' }),
        'token-cand',
      );
      expect(routeSpy).toHaveBeenCalledWith(
        expect.objectContaining({ mode: 'car' }),
        'token-cand',
        expect.any(AbortSignal),
      );
    });
  });
});
