import { useState, useRef, useEffect } from "react";
import { Link } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import Navbar from "@/components/Navbar";
import SiteBackground from "@/components/SiteBackground";
import FooterSection from "@/components/FooterSection";
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  ExternalLink,
  Youtube,
  Radio,
  Music,
  Share2,
  Check,
} from "lucide-react";
import { useSongsData, DEEZER_ARTIST_COVER, OFFICIAL_YOUTUBE_CHANNEL, type Song } from "@/hooks/useSongsData";

export default function SongsPage() {
  const { songs } = useSongsData();
  const [currentSongIndex, setCurrentSongIndex] = useState<number>(0);
  const [isPlayingSynth, setIsPlayingSynth] = useState(false);
  const [volume, setVolume] = useState(0.5);
  const [isMuted, setIsMuted] = useState(false);
  const [activeVideoId, setActiveVideoId] = useState<string>(songs[0]?.youtubeId || "dQMyeL9CDks");
  const [copied, setCopied] = useState(false);

  // Web Audio Synth
  const audioCtxRef = useRef<AudioContext | null>(null);
  const oscNodesRef = useRef<OscillatorNode[]>([]);
  const gainNodeRef = useRef<GainNode | null>(null);

  const activeSong = songs[currentSongIndex] || songs[0];

  const stopSynth = () => {
    oscNodesRef.current.forEach((osc) => {
      try {
        osc.stop();
        osc.disconnect();
      } catch (e) {
        // ignore
      }
    });
    oscNodesRef.current = [];
    setIsPlayingSynth(false);
  };

  const playSynth = (song: Song) => {
    stopSynth();
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === "suspended") {
        ctx.resume();
      }

      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(isMuted ? 0 : volume * 0.35, ctx.currentTime);
      masterGain.connect(ctx.destination);
      gainNodeRef.current = masterGain;

      // Harmonic chord voices based on fundamental frequency
      const f = song.freq || 261.63;
      const freqs = [f, f * 1.25, f * 1.5, f * 2]; // root, major 3rd, 5th, octave

      const newOscs = freqs.map((hz, idx) => {
        const osc = ctx.createOscillator();
        osc.type = idx % 2 === 0 ? "sine" : "triangle";
        osc.frequency.setValueAtTime(hz, ctx.currentTime);

        const subGain = ctx.createGain();
        subGain.gain.setValueAtTime(0.25 / (idx + 1), ctx.currentTime);
        osc.connect(subGain);
        subGain.connect(masterGain);

        osc.start();
        return osc;
      });

      oscNodesRef.current = newOscs;
      setIsPlayingSynth(true);
    } catch (e) {
      console.error("Audio synth error:", e);
    }
  };

  const toggleSynth = (index: number) => {
    if (currentSongIndex === index && isPlayingSynth) {
      stopSynth();
    } else {
      setCurrentSongIndex(index);
      playSynth(songs[index]);
    }
  };

  const selectSongAndVideo = (index: number) => {
    setCurrentSongIndex(index);
    const s = songs[index];
    if (s?.youtubeId) {
      setActiveVideoId(s.youtubeId);
    }
    // Scroll to video player
    setTimeout(() => {
      const el = document.getElementById("video-stream-player");
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }, 50);
  };

  useEffect(() => {
    if (gainNodeRef.current && audioCtxRef.current) {
      gainNodeRef.current.gain.setValueAtTime(isMuted ? 0 : volume * 0.35, audioCtxRef.current.currentTime);
    }
  }, [volume, isMuted]);

  useEffect(() => {
    return () => {
      stopSynth();
    };
  }, []);

  const handleShare = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="relative min-h-screen bg-white text-slate-900 dark:bg-black dark:text-slate-100 selection:bg-blue-500/30 selection:text-blue-200 transition-colors duration-300">
      <Helmet>
        <title>Songs - MD. Shinha Sarder</title>
        <meta
          name="description"
          content="Official discography, music videos, and ambient instrumental releases by MD. Shinha Sarder."
        />
        <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" />
        <link rel="canonical" href="https://mdshinhasarder.com/songs" />
        <meta property="og:title" content="Songs - MD. Shinha Sarder" />
        <meta
          property="og:description"
          content="Official discography, music videos, and ambient instrumental releases by MD. Shinha Sarder."
        />
        <meta property="og:type" content="website" />
        <meta property="og:url" content="https://mdshinhasarder.com/songs" />
        <meta property="og:image" content="https://mdshinhasarder.com/profile.webp" />
        <meta property="og:image:alt" content="Official Music & Discography by MD. Shinha Sarder" />
        <meta property="og:site_name" content="MD. Shinha Sarder" />
        <meta property="og:locale" content="en_US" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:site" content="@mdshinhasarder" />
        <meta name="twitter:creator" content="@mdshinhasarder" />
        <meta name="twitter:title" content="Songs - MD. Shinha Sarder" />
        <meta
          name="twitter:description"
          content="Official discography, music videos, and ambient instrumental releases by MD. Shinha Sarder."
        />
        <meta name="twitter:image" content="https://mdshinhasarder.com/profile.webp" />
        <script type="application/ld+json">
          {JSON.stringify({
            "@context": "https://schema.org",
            "@graph": [
              {
                "@type": "CollectionPage",
                "@id": "https://mdshinhasarder.com/songs#webpage",
                url: "https://mdshinhasarder.com/songs",
                name: "Songs - MD. Shinha Sarder",
                description: "Official discography, music videos, and ambient instrumental releases by MD. Shinha Sarder.",
                mainEntity: {
                  "@type": "ItemList",
                  numberOfItems: songs.length,
                  itemListElement: songs.slice(0, 20).map((s, idx) => ({
                    "@type": "ListItem",
                    position: idx + 1,
                    item: {
                      "@type": "MusicRecording",
                      name: s.title,
                      genre: s.genre,
                      datePublished: s.year,
                      url: s.youtubeUrl || s.deezerUrl || "https://mdshinhasarder.com/songs",
                      byArtist: { "@type": "Person", name: "MD. Shinha Sarder" },
                    },
                  })),
                },
              },
              {
                "@type": "BreadcrumbList",
                itemListElement: [
                  { "@type": "ListItem", position: 1, name: "Home", item: "https://mdshinhasarder.com/" },
                  { "@type": "ListItem", position: 2, name: "Songs", item: "https://mdshinhasarder.com/songs" },
                ],
              },
            ],
          })}
        </script>
      </Helmet>

      <SiteBackground />

      <div className="relative z-10 flex flex-col min-h-screen">
        <Navbar />

        <main className="flex-1 container mx-auto px-4 sm:px-6 pt-24 pb-16 max-w-5xl">
          {/* Page Header */}
          <div className="mb-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-neutral-800 pb-5">
            <div>
              <div className="mb-2 flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-neutral-400">
                <Link to="/" className="hover:text-blue-600 dark:hover:text-white transition-colors">Home</Link>
                <span>/</span>
                <span className="text-slate-900 dark:text-white font-medium">Songs</span>
              </div>
              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
                Songs
              </h1>
            </div>

            <div className="flex items-center gap-2">
              <a
                href={OFFICIAL_YOUTUBE_CHANNEL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:bg-neutral-800 text-xs font-medium text-slate-700 dark:text-neutral-200 transition-colors"
              >
                <Youtube size={14} className="text-red-500" />
                <span>YouTube Channel</span>
              </a>
              <a
                href="https://www.deezer.com/en/artist/338551431"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:bg-neutral-800 text-xs font-medium text-slate-700 dark:text-neutral-200 transition-colors"
              >
                <Radio size={14} className="text-blue-600 dark:text-sky-400" />
                <span>Deezer</span>
              </a>
              <button
                onClick={handleShare}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:bg-neutral-800 text-xs font-medium text-slate-700 dark:text-neutral-200 transition-colors"
              >
                {copied ? <Check size={14} className="text-emerald-500" /> : <Share2 size={14} />}
                <span>{copied ? "Copied" : "Share"}</span>
              </button>
            </div>
          </div>

          {/* Featured Video Player Container with Blue UI/UX Board */}
          <div id="video-stream-player" className="my-8 scroll-mt-24 blue-uix-board p-5 sm:p-7 rounded-2xl sm:rounded-3xl shadow-sm dark:shadow-2xl">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-red-600 text-white shadow-md shadow-red-600/30">
                  <Youtube className="w-5 h-5 text-white" />
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-red-600 dark:text-red-400 tracking-wider block">Live Stream Player</span>
                  <span className="text-sm font-bold text-slate-900 dark:text-white">Now Streaming: {activeSong?.title}</span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={activeSong?.youtubeUrl || `https://www.youtube.com/watch?v=${activeVideoId}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold shadow-md shadow-red-600/30 transition-transform hover:scale-105"
                >
                  <Youtube size={13} />
                  <span>Stream on YouTube (Direct HD)</span>
                  <ExternalLink size={11} />
                </a>
              </div>
            </div>

            <div className="aspect-video w-full rounded-2xl overflow-hidden bg-slate-950 border border-slate-200 dark:border-blue-500/30 shadow-md dark:shadow-2xl relative">
              <iframe
                src={`https://www.youtube.com/embed/${activeVideoId}?autoplay=1&rel=0&playsinline=1`}
                title={activeSong?.title || "MD. Shinha Sarder Music Video"}
                className="w-full h-full"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                referrerPolicy="strict-origin-when-cross-origin"
                allowFullScreen
              />
            </div>

            <div className="mt-3 p-3.5 rounded-xl blue-uix-card flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-700 dark:text-blue-200 shadow-sm">
              <span className="text-center sm:text-left">
                If YouTube restricts embed playback on your browser, stream the official video directly on YouTube.
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={activeSong?.youtubeUrl || `https://www.youtube.com/watch?v=${activeVideoId}`}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1 rounded-lg bg-red-50 text-red-700 hover:bg-red-600 hover:text-white border border-red-200 dark:bg-red-600/30 dark:text-red-300 dark:hover:bg-red-600 dark:hover:text-white dark:border-red-500/40 transition-colors font-semibold flex items-center gap-1"
                >
                  <span>Open Video in YouTube</span>
                  <ExternalLink size={11} />
                </a>
                <a
                  href="https://www.deezer.com/artist/338551431"
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1 rounded-lg bg-amber-50 text-amber-700 hover:bg-amber-500 hover:text-white border border-amber-200 dark:bg-amber-500/20 dark:text-amber-300 dark:hover:bg-amber-500 dark:hover:text-white dark:border-amber-500/30 transition-colors font-semibold flex items-center gap-1"
                >
                  <Radio size={11} />
                  <span>Deezer Audio</span>
                </a>
              </div>
            </div>
          </div>

          {/* Deezer Official Stream Player in Container */}
          <div className="mb-8 rounded-2xl overflow-hidden border border-slate-200 dark:border-blue-500/30 bg-black shadow-md dark:shadow-xl">
            <iframe
              title="Deezer Artist Stream"
              src="https://widget.deezer.com/widget/dark/artist/338551431"
              width="100%"
              height="152"
              frameBorder="0"
              allow="encrypted-media; clipboard-write"
              className="w-full"
            />
          </div>

          {/* Interactive Synth Audio Controls Bar in Blue UI/UX Card */}
          <div className="p-4 sm:p-5 rounded-2xl blue-uix-card mb-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs shadow-sm">
            <div className="flex items-center gap-3">
              <button
                onClick={() => toggleSynth(currentSongIndex)}
                className="w-10 h-10 rounded-full bg-blue-600 hover:bg-blue-500 text-white flex items-center justify-center shadow-md shadow-blue-600/35 transition-all hover:scale-105"
                title={isPlayingSynth ? "Pause Audio Synth" : "Play Harmonic Audio Synth"}
              >
                {isPlayingSynth ? <Pause size={15} /> : <Play size={15} className="ml-0.5" />}
              </button>
              <div>
                <span className="text-blue-600 dark:text-sky-300 text-[10px] uppercase font-bold tracking-wider block">Interactive Audio Synth</span>
                <strong className="text-slate-900 dark:text-white text-sm">{activeSong?.title} ({activeSong?.freq} Hz)</strong>
              </div>
            </div>

            <div className="flex items-center gap-3 w-full sm:w-auto">
              <button
                onClick={() => setIsMuted(!isMuted)}
                className="text-slate-600 hover:text-slate-900 dark:text-blue-300 dark:hover:text-white p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-blue-900/40 transition-colors"
                title={isMuted ? "Unmute" : "Mute"}
              >
                {isMuted ? <VolumeX size={17} /> : <Volume2 size={17} />}
              </button>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={isMuted ? 0 : volume}
                onChange={(e) => {
                  setVolume(parseFloat(e.target.value));
                  setIsMuted(false);
                }}
                className="w-28 accent-blue-600 dark:accent-sky-400 h-1.5 bg-slate-200 dark:bg-blue-950 rounded-lg cursor-pointer"
              />
              <span className="font-mono text-blue-600 dark:text-sky-300 text-xs font-semibold">{activeSong?.duration}</span>
            </div>
          </div>

          {/* Song Catalog List with High-Contrast Blue UI/UX Rows */}
          <div className="border border-slate-200 dark:border-blue-500/30 rounded-2xl divide-y divide-slate-200 dark:divide-blue-500/20 overflow-hidden bg-white dark:bg-[#061230]/80 shadow-sm dark:shadow-xl">
            {songs.map((song: Song, idx: number) => {
              const isCurrent = currentSongIndex === idx;
              const hasVideo = Boolean(song.youtubeId);
              return (
                <div
                  key={song.id}
                  className={`p-3.5 sm:p-4 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    isCurrent ? "bg-blue-50 border-l-4 border-l-blue-600 dark:bg-blue-900/40 dark:border-l-sky-400" : "hover:bg-slate-50 dark:hover:bg-blue-900/20"
                  }`}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="w-6 h-6 rounded-full bg-slate-100 border border-slate-200 text-slate-700 dark:bg-blue-950 dark:border-blue-500/30 dark:text-sky-300 text-xs font-mono font-bold flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>

                    <div className="w-12 h-12 rounded-lg overflow-hidden shrink-0 border border-slate-200 dark:border-blue-400/30 bg-black shadow-sm">
                      <img
                        src={`/images/${song.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '').slice(0, 60)}.jpg`}
                        alt={song.title}
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          e.currentTarget.src = song.youtubeId ? `https://i.ytimg.com/vi/${song.youtubeId}/hqdefault.jpg` : (song.cover || DEEZER_ARTIST_COVER);
                        }}
                      />
                    </div>

                    <div className="min-w-0">
                      <h3 className="font-bold text-slate-900 dark:text-white text-sm truncate">{song.title}</h3>
                      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-blue-200/90 mt-0.5">
                        <span>{song.genre}</span>
                        <span>·</span>
                        <span>{song.year}</span>
                        <span>·</span>
                        <span>{song.duration}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                    {/* Watch video stream button */}
                    <button
                      onClick={() => selectSongAndVideo(idx)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                        activeVideoId === song.youtubeId
                          ? "bg-red-600 text-white font-semibold shadow-sm"
                          : "bg-red-50 text-red-700 hover:bg-red-600 hover:text-white border border-red-200 dark:bg-red-950/40 dark:hover:bg-red-600 dark:text-red-300 dark:hover:text-white dark:border-red-800/40"
                      }`}
                    >
                      <Play size={12} className="fill-current" />
                      <span>{activeVideoId === song.youtubeId ? "Now Streaming" : "Stream"}</span>
                    </button>

                    {/* Synth toggle */}
                    <button
                      onClick={() => toggleSynth(idx)}
                      className={`p-2 rounded-lg transition-colors ${
                        isCurrent && isPlayingSynth
                          ? "bg-blue-600 text-white shadow-sm"
                          : "bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-300 border border-slate-200 dark:border-transparent"
                      }`}
                      title="Play synth audio"
                    >
                      {isCurrent && isPlayingSynth ? <Pause size={14} /> : <Music size={14} />}
                    </button>

                    {/* Deezer track / artist link */}
                    <a
                      href={song.deezerUrl || "https://www.deezer.com/artist/338551431"}
                      target="_blank"
                      rel="noreferrer"
                      className="p-2 rounded-lg bg-slate-100 hover:bg-amber-100 text-slate-600 hover:text-amber-600 dark:bg-slate-800 dark:hover:bg-amber-500/20 dark:text-slate-400 dark:hover:text-amber-300 border border-slate-200 dark:border-transparent transition-colors"
                      title="Stream on Deezer"
                    >
                      <Radio size={14} />
                    </a>

                    {/* YouTube external link */}
                    <a
                      href={song.youtubeUrl || OFFICIAL_YOUTUBE_CHANNEL}
                      target="_blank"
                      rel="noreferrer"
                      className="p-2 rounded-lg bg-slate-100 hover:bg-red-100 text-slate-600 hover:text-red-600 dark:bg-slate-800 dark:hover:bg-red-600/30 dark:text-slate-400 dark:hover:text-red-400 border border-slate-200 dark:border-transparent transition-colors"
                      title="Open on YouTube"
                    >
                      <ExternalLink size={14} />
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </main>

        <FooterSection />
      </div>
    </div>
  );
}
