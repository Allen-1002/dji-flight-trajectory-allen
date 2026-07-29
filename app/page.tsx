"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flightClips } from "./flight-data";

type FlightPoint = readonly [number, number, number, number];

const colors = ["#2563eb", "#ef4444", "#10b981", "#8b5cf6", "#f59e0b", "#06b6d4"];

function formatClock(value: number) {
  return new Date(value).toLocaleTimeString("zh-CN", {
    timeZone: "Asia/Shanghai",
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    fractionalSecondDigits: 3,
  });
}

function formatStart(value: number) {
  return new Date(value).toLocaleTimeString("zh-CN", {
    timeZone: "Asia/Shanghai",
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export default function Home() {
  const mapNode = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import("leaflet").Map | null>(null);
  const routeRefs = useRef<import("leaflet").Polyline[]>([]);
  const cursorRef = useRef<import("leaflet").CircleMarker | null>(null);
  const trailRef = useRef<import("leaflet").Polyline | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const animationRef = useRef<number | null>(null);
  const lastFrameRef = useRef<number | null>(null);

  const timeline = useMemo(() => {
    let cursor = 0;
    return flightClips.map((clip) => {
      const duration = clip.points.at(-1)?.[0] ?? 0;
      const item = { start: cursor, duration };
      cursor += duration;
      return item;
    });
  }, []);

  const totalDuration = useMemo(
    () => timeline.reduce((sum, item) => sum + item.duration, 0),
    [timeline],
  );

  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(4);

  const locate = useCallback(
    (displayTime: number) => {
      for (let index = 0; index < flightClips.length; index += 1) {
        const clip = flightClips[index];
        const slot = timeline[index];
        if (displayTime <= slot.start + slot.duration || index === flightClips.length - 1) {
          const local = Math.max(0, Math.min(slot.duration, displayTime - slot.start));
          let low = 0;
          let high = clip.points.length - 1;
          while (low < high) {
            const middle = Math.ceil((low + high) / 2);
            if (clip.points[middle][0] <= local) low = middle;
            else high = middle - 1;
          }
          return { clip, index, local, pointIndex: low, point: clip.points[low] as FlightPoint };
        }
      }
      const clip = flightClips[0];
      return { clip, index: 0, local: 0, pointIndex: 0, point: clip.points[0] as FlightPoint };
    },
    [timeline],
  );

  const current = locate(time);

  useEffect(() => {
    let disposed = false;
    async function createMap() {
      if (!mapNode.current || mapRef.current) return;
      const L = await import("leaflet");
      if (disposed || !mapNode.current) return;
      const map = L.map(mapNode.current, {
        zoomControl: true,
        attributionControl: true,
        preferCanvas: true,
      });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap contributors",
      }).addTo(map);
      L.control.scale({ imperial: false, position: "bottomleft" }).addTo(map);

      const allPoints: [number, number][] = [];
      routeRefs.current = flightClips.map((clip, index) => {
        const latlngs = clip.points.map((point) => {
          const latlng: [number, number] = [point[1], point[2]];
          allPoints.push(latlng);
          return latlng;
        });
        const line = L.polyline(latlngs, {
          color: colors[index],
          weight: 3,
          opacity: 0.68,
        }).addTo(map);
        L.circleMarker(latlngs[0], {
          radius: 5,
          color: "#fff",
          weight: 2,
          fillColor: colors[index],
          fillOpacity: 1,
        })
          .addTo(map)
          .bindTooltip(clip.id, { permanent: true, direction: "top", className: "segment-label" });
        L.circleMarker(latlngs.at(-1)!, {
          radius: 4,
          color: colors[index],
          weight: 2,
          fillColor: "#fff",
          fillOpacity: 1,
        }).addTo(map);
        return line;
      });

      map.fitBounds(L.latLngBounds(allPoints).pad(0.12), { padding: [28, 28] });
      const first = flightClips[0].points[0];
      cursorRef.current = L.circleMarker([first[1], first[2]], {
        radius: 8,
        color: "#fff",
        weight: 3,
        fillColor: "#111827",
        fillOpacity: 1,
      }).addTo(map);
      trailRef.current = L.polyline([], { color: "#111827", weight: 4, opacity: 0.95 }).addTo(map);
      mapRef.current = map;
      window.setTimeout(() => map.invalidateSize(), 80);
    }

    createMap();

    return () => {
      disposed = true;
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    routeRefs.current.forEach((route, index) => {
      route.setStyle({ weight: index === current.index ? 6 : 3, opacity: index === current.index ? 1 : 0.62 });
    });
    cursorRef.current?.setLatLng([current.point[1], current.point[2]]);
    trailRef.current?.setLatLngs(
      current.clip.points.slice(0, current.pointIndex + 1).map((point) => [point[1], point[2]]),
    );
  }, [current.clip, current.index, current.point, current.pointIndex]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.playbackRate = speed;
    const target = current.local / 1000;
    if (video.readyState >= 1 && Math.abs(video.currentTime - target) > 0.18) video.currentTime = target;
    if (playing) video.play().catch(() => undefined);
    else video.pause();
  }, [current.index, current.local, playing, speed]);

  useEffect(() => {
    if (!playing) {
      lastFrameRef.current = null;
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
      return;
    }
    const tick = (now: number) => {
      const previous = lastFrameRef.current ?? now;
      lastFrameRef.current = now;
      setTime((value) => {
        const next = value + (now - previous) * speed;
        if (next >= totalDuration) {
          setPlaying(false);
          return totalDuration;
        }
        return next;
      });
      animationRef.current = requestAnimationFrame(tick);
    };
    animationRef.current = requestAnimationFrame(tick);
    return () => {
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
    };
  }, [playing, speed, totalDuration]);

  const seek = (next: number) => {
    setTime(Math.max(0, Math.min(totalDuration, next)));
  };

  const togglePlay = () => {
    if (time >= totalDuration) setTime(0);
    setPlaying((value) => !value);
  };

  const handleVideoReady = () => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = current.local / 1000;
    video.playbackRate = speed;
    if (playing) video.play().catch(() => undefined);
  };

  return (
    <main className="app-shell">
      <header className="site-header">
        <div>
          <p className="eyebrow">DJI MINI 4 PRO · WGS-84</p>
          <h1>飞行轨迹回溯</h1>
        </div>
        <div className="header-summary">
          <strong>6 段 · 画面与轨迹同步</strong>
          <span>2026-07-29 05:07–05:23（北京时间）</span>
        </div>
      </header>

      <section className="replay-panel" aria-label="飞行轨迹和原视频同步回放">
        <div className="visual-grid">
          <div className="map-shell">
            <div ref={mapNode} id="flight-map" aria-label="飞行轨迹地图" />
            <div className="map-hud">
              <strong>{formatClock(current.clip.start + current.local)}</strong>
              <span>片段 {current.clip.id}</span>
            </div>
            <a
              className="map-link"
              href={`https://www.openstreetmap.org/?mlat=${current.point[1]}&mlon=${current.point[2]}#map=18/${current.point[1]}/${current.point[2]}`}
              target="_blank"
              rel="noreferrer"
            >
              打开地图
            </a>
          </div>

          <div className="video-shell">
            <video
              key={current.clip.id}
              ref={videoRef}
              src={current.clip.video}
              playsInline
              preload="auto"
              muted
              onLoadedMetadata={handleVideoReady}
              aria-label={`视频片段 ${current.clip.id}`}
            />
            <div className="video-badge">原视频 · {current.clip.id}</div>
            <div className="video-caption">
              <strong>{formatStart(current.clip.start)}</strong>
              <span>{current.clip.distance.toFixed(0)} m · {current.clip.file.replace("_video_d_logm.mp4", "")}</span>
            </div>
          </div>
        </div>

        <div className="control-panel">
          <div className="playback-row">
            <button className="play-button" type="button" onClick={togglePlay} aria-label={playing ? "暂停" : "播放"}>
              {playing ? "❚❚" : "▶"}
            </button>
            <input
              className="timeline"
              type="range"
              min={0}
              max={1000}
              value={Math.round((time / totalDuration) * 1000)}
              onChange={(event) => {
                setPlaying(false);
                seek((Number(event.target.value) / 1000) * totalDuration);
              }}
              aria-label="回放时间轴"
            />
            <select value={speed} onChange={(event) => setSpeed(Number(event.target.value))} aria-label="播放速度">
              <option value={1}>1×</option>
              <option value={2}>2×</option>
              <option value={4}>4×</option>
              <option value={8}>8×</option>
            </select>
          </div>

          <div className="clip-list" aria-label="选择视频片段">
            {flightClips.map((clip, index) => (
              <button
                key={clip.id}
                type="button"
                className={index === current.index ? "clip-button active" : "clip-button"}
                style={{ "--clip-color": colors[index] } as React.CSSProperties}
                onClick={() => {
                  setPlaying(false);
                  seek(timeline[index].start);
                }}
              >
                <strong>{clip.id}</strong>
                <span>{formatStart(clip.start)} · {clip.distance.toFixed(0)} m</span>
              </button>
            ))}
          </div>
        </div>

        <div className="metrics" aria-live="polite">
          <div><span>当前片段</span><strong>{current.clip.id}</strong></div>
          <div><span>GPS 坐标</span><strong>{current.point[1].toFixed(6)}, {current.point[2].toFixed(6)}</strong></div>
          <div><span>片段内距离</span><strong>{current.point[3].toFixed(1)} m</strong></div>
          <div><span>片段进度</span><strong>{Math.round((current.local / timeline[current.index].duration) * 100)}%</strong></div>
        </div>
      </section>

      <footer>
        轨迹来自视频内嵌 djmd 遥测；网页播放版保留完整画面与时长，并转换为手机浏览器兼容格式。
      </footer>
    </main>
  );
}
