import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import {
    Table,
    TableBody,
    TableCaption,
    TableCell,
    TableFooter,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import {
    Meter,
    MeterIndicator,
    MeterLabel,
    MeterTrack,
    MeterValue,
} from "@/components/ui/meter";
import { Input } from "@/components/ui/input";
import {
    Dialog,
    DialogClose,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogPanel,
    DialogPopup,
    DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { CheckIcon, RefreshCcw } from "lucide-react";

// Types for YouTube API responses
interface PlaylistItem {
    id: string;
    title: string;
    link: string;
    duration: string; // ISO 8601 duration
    position: number;
}

// Helper: convert ISO 8601 duration (PT1H2M3S) to seconds
function isoDurationToSeconds(duration: string): number {
    const match = duration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
    if (!match) return 0;
    const hours = parseInt(match[1] || "0");
    const minutes = parseInt(match[2] || "0");
    const seconds = parseInt(match[3] || "0");
    return hours * 3600 + minutes * 60 + seconds;
}

// Helper: format seconds as HH:MM:SS
function formatDuration(seconds: number): string {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return [h, m, s].map((v) => v.toString().padStart(2, "0")).join(":");
}

// Extract playlist ID from various YouTube URL formats
function extractPlaylistId(url: string): string | null {
    const patterns = [
        /[?&]list=([^&]+)/,
        /youtube\.com\/playlist\?list=([^&]+)/,
        /youtu\.be\/.*[?&]list=([^&]+)/,
    ];
    for (const pattern of patterns) {
        const match = url.match(pattern);
        if (match) return match[1];
    }
    return null;
}

export default function HomePage() {
    // State
    const [apiKey, setApiKey] = useState("");
    const [playlistUrl, setPlaylistUrl] = useState("");
    const [playlistId, setPlaylistId] = useState("");
    const [videos, setVideos] = useState<PlaylistItem[]>([]);
    const [completed, setCompleted] = useState<Record<string, boolean>>({});
    const [loading, setLoading] = useState(false);
    const [totalDuration, setTotalDuration] = useState(0); // seconds
    const [completedDuration, setCompletedDuration] = useState(0);
    const [apiKeyDialogOpen, setApiKeyDialogOpen] = useState(false);

    // Load stored API key and last playlist on mount
    useEffect(() => {
        const storedApiKey = localStorage.getItem("youtube_api_key") || "AIzaSyAY6GLBhGEnP7CdIyrRec76qvy0qgOp4mU";
        if (storedApiKey) setApiKey(storedApiKey);

        const lastPlaylistId = localStorage.getItem("last_playlist_id");
        const lastPlaylistUrl = localStorage.getItem("last_playlist_url");
        if (lastPlaylistId && lastPlaylistUrl) {
            setPlaylistId(lastPlaylistId);
            setPlaylistUrl(lastPlaylistUrl);
            loadCachedPlaylist(lastPlaylistId);
        }
    }, []);

    // Load playlist from cache (videos + completed status)
    const loadCachedPlaylist = (pid: string) => {
        const cached = localStorage.getItem(`playlist_${pid}`);
        if (cached) {
            try {
                const { videos: cachedVideos, totalDuration: cachedTotal } = JSON.parse(cached);
                setVideos(cachedVideos);
                setTotalDuration(cachedTotal);

                const storedCompleted = localStorage.getItem(`completed_${pid}`);
                if (storedCompleted) {
                    setCompleted(JSON.parse(storedCompleted));
                } else {
                    // Initialize all as not completed
                    const initial = cachedVideos.reduce(
                        (acc: Record<string, boolean>, v: PlaylistItem) => ({ ...acc, [v.id]: false }),
                        {}
                    );
                    setCompleted(initial);
                }
            } catch (e) {
                console.error("Failed to parse cached playlist", e);
            }
        }
    };

    // Save API key to local storage and close dialog
    const saveApiKey = () => {
        localStorage.setItem("youtube_api_key", apiKey);
        setApiKeyDialogOpen(false);
    };

    // Fetch playlist from YouTube API (optionally ignore cache)
    const fetchPlaylist = async (ignoreCache = false) => {
        if (!apiKey) {
            alert("Please set your YouTube API key first.");
            setApiKeyDialogOpen(true);
            return;
        }

        const pid = extractPlaylistId(playlistUrl);
        if (!pid) {
            alert("Invalid YouTube playlist URL.");
            return;
        }

        setPlaylistId(pid);
        localStorage.setItem("last_playlist_id", pid);
        localStorage.setItem("last_playlist_url", playlistUrl);

        // Use cache unless forced refresh
        if (!ignoreCache) {
            const cached = localStorage.getItem(`playlist_${pid}`);
            if (cached) {
                loadCachedPlaylist(pid);
                return;
            }
        }

        setLoading(true);
        try {
            // 1. Fetch all playlist items (paginated)
            let allItems: any[] = [];
            let nextPageToken = "";
            do {
                const itemsUrl = `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=50&playlistId=${pid}&key=${apiKey}${nextPageToken ? `&pageToken=${nextPageToken}` : ""
                    }`;
                const res = await fetch(itemsUrl);
                const data = await res.json();
                if (data.error) throw new Error(data.error.message);
                allItems = allItems.concat(data.items);
                nextPageToken = data.nextPageToken;
            } while (nextPageToken);

            if (allItems.length === 0) {
                setVideos([]);
                setTotalDuration(0);
                setCompleted({});
                return;
            }

            // 2. Get all video IDs
            const videoIds = allItems.map((item) => item.snippet.resourceId.videoId);

            // 3. Fetch durations in batches of 50
            const durationMap: Record<string, string> = {};
            const batchSize = 50;
            for (let i = 0; i < videoIds.length; i += batchSize) {
                const batch = videoIds.slice(i, i + batchSize);
                const detailsUrl = `https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=${batch.join(
                    ","
                )}&key=${apiKey}`;
                const detailsRes = await fetch(detailsUrl);
                const detailsData = await detailsRes.json();
                if (detailsData.error) throw new Error(detailsData.error.message);

                detailsData.items.forEach((item: any) => {
                    durationMap[item.id] = item.contentDetails.duration;
                });
            }

            // 4. Build video list
            const videoList: PlaylistItem[] = allItems.map((item, index) => {
                const videoId = item.snippet.resourceId.videoId;

                return {
                    id: videoId,
                    title: item.snippet.title,
                    link: `https://youtu.be/${videoId}`,
                    duration: durationMap[videoId] || "PT0S",
                    position: index + 1,
                };
            });

            const totalSec = videoList.reduce((acc, v) => acc + isoDurationToSeconds(v.duration), 0);

            setVideos(videoList);
            setTotalDuration(totalSec);

            // 5. Initialize completed map (all false)
            const initialCompleted = videoList.reduce((acc, v) => ({ ...acc, [v.id]: false }), {});
            setCompleted(initialCompleted);

            // 6. Cache videos and total duration
            localStorage.setItem(
                `playlist_${pid}`,
                JSON.stringify({ videos: videoList, totalDuration: totalSec })
            );
            localStorage.setItem(`completed_${pid}`, JSON.stringify(initialCompleted));
        } catch (error: any) {
            console.error("Fetch error:", error);
            alert(`Failed to load playlist: ${error.message}`);
        } finally {
            setLoading(false);
        }
    };

    // Handle toggle switch
    const handleToggle = (videoId: string, checked: boolean) => {
        setCompleted((prev) => {
            const updated = { ...prev, [videoId]: checked };
            if (playlistId) {
                localStorage.setItem(`completed_${playlistId}`, JSON.stringify(updated));
            }
            return updated;
        });
    };

    // Recalculate completed duration whenever videos or completed changes
    useEffect(() => {
        if (videos.length === 0) {
            setCompletedDuration(0);
            return;
        }
        const total = videos.reduce((acc, v) => {
            if (completed[v.id]) {
                return acc + isoDurationToSeconds(v.duration);
            }
            return acc;
        }, 0);
        setCompletedDuration(total);
    }, [videos, completed]);

    // Count completed videos
    const completedCount = Object.values(completed).filter(Boolean).length;

    const remainingSeconds = totalDuration - completedDuration;
    const remainingFormatted = formatDuration(remainingSeconds);

    return (
        <main className="flex min-h-svh p-4">
            <div className="flex w-full max-w-5xl mx-auto flex-col gap-4">
                <h1>
                    {totalDuration > 0 && (
                        <div className="text-3xl text-muted-foreground font-extralight">
                            You have watched <span className="font-medium">{((completedDuration / totalDuration) * 100).toFixed(1)}% </span> of this <a href={playlistUrl} className="underline decoration-1 underline-offset-2" target="_blank">playlist</a>
                        </div>
                    )}
                </h1>
                {/* Playlist URL input and controls */}
                <div className="flex gap-2">
                    <Input
                        placeholder="https://youtube.com/playlist?list=..."
                        value={playlistUrl}
                        onChange={(e) => setPlaylistUrl(e.target.value)}
                        size={"lg"}
                        spellCheck={false}
                        className="flex-1"
                    />
                    <Button onClick={() => fetchPlaylist(false)} disabled={loading} size={"lg"}>
                        {loading ? "Loading..." : "Load"}
                    </Button>
                    {videos.length > 0 && (
                        <Button
                            variant="outline"
                            onClick={() => fetchPlaylist(true)}
                            disabled={loading}
                            title="Refresh from YouTube"
                            size={"icon-lg"}
                        >
                            <RefreshCcw />
                        </Button>
                    )}
                </div>
                <Meter value={((completedDuration / totalDuration) * 100)} className={"my-2"}>
                    <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center text-sm gap-2">
                            {formatDuration(completedDuration)} done
                        </span>
                        <MeterLabel className={"text-sm"}>{remainingFormatted} left</MeterLabel>
                    </div>
                    <MeterTrack className={"rounded"}>
                        <MeterIndicator className={"rounded"} />
                    </MeterTrack>
                </Meter>
                {/* Video table */}
                {videos.length > 0 && (
                    <>
                        <Table>
                            <TableCaption className="sr-only">Playlist videos</TableCaption>
                            <TableHeader>
                                <TableRow>
                                    <TableHead className="w-12">No.</TableHead>
                                    <TableHead>Title</TableHead>
                                    <TableHead>Link</TableHead>
                                    <TableHead className="w-24">Completed</TableHead>
                                    <TableHead className="w-24">Duration</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {videos.map((video) => (
                                    <TableRow key={video.id}>
                                        <TableCell className="font-medium">{video.position}</TableCell>
                                        <TableCell>{video.title}</TableCell>
                                        <TableCell>
                                            <a
                                                href={video.link}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="underline"
                                            >
                                                Watch
                                            </a>
                                        </TableCell>
                                        <TableCell>
                                            <Switch
                                                aria-label="toggle completed"
                                                checked={completed[video.id] || false}
                                                onCheckedChange={(checked) => handleToggle(video.id, checked)}
                                            />
                                        </TableCell>
                                        <TableCell>{formatDuration(isoDurationToSeconds(video.duration))}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                            <TableFooter>
                                <TableRow>
                                    <TableCell colSpan={4}>Total Playlist Duration</TableCell>
                                    <TableCell>{formatDuration(totalDuration)}</TableCell>
                                </TableRow>
                            </TableFooter>
                        </Table>
                        <div className="text-sm text-muted-foreground">
                            {completedCount} of {videos.length} videos completed
                        </div>
                    </>
                )}

                {/* API Key section with Dialog */}
                <div className="flex items-center gap-2 justify-center">
                    <Button onClick={() => setApiKeyDialogOpen(true)} variant="outline" size={"lg"}>
                        {apiKey ? "Change API Key" : "Set API Key"}
                        {apiKey && <Badge variant="outline" className="bg-success/5"><CheckIcon className="text-success" /> Saved</Badge>}
                    </Button>
                </div>

                {/* API Key Dialog */}
                <Dialog open={apiKeyDialogOpen} onOpenChange={setApiKeyDialogOpen}>
                    <DialogPopup className="sm:max-w-sm">
                        <DialogHeader>
                            <DialogTitle>YouTube API Key</DialogTitle>
                            <DialogDescription>
                                <p>
                                    Enter your YouTube Data API v3 key. It will be stored locally in your browser.
                                </p>
                                <br />
                                <p>
                                    Create your API key{" "}
                                    <a href="https://console.cloud.google.com/apis/credentials" target="_blank" className="underline">here</a>. Click on create credentials → API key → Rename → Then click Create
                                </p>
                            </DialogDescription>
                        </DialogHeader>
                        <DialogPanel className="grid gap-4">
                            <Field>
                                <FieldLabel>API Key</FieldLabel>
                                <Input
                                    value={apiKey}
                                    onChange={(e) => setApiKey(e.target.value)}
                                    placeholder="AIzaSy..."
                                    type="password"
                                />
                            </Field>
                        </DialogPanel>
                        <DialogFooter>
                            <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
                            <Button onClick={saveApiKey}>Save</Button>
                        </DialogFooter>
                    </DialogPopup>
                </Dialog>

                <footer className="w-full text-center mt-8 text-sm">Crafted with ♥️ by <a href="https://github.com/ayushsingh-ayushsingh" target="_blank" className="underline">Ayush Singh</a></footer>
            </div>
        </main>
    );
}