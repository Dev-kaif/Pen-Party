"use client";

import { isSignedOutError } from "@/Component/axios/index";
import { getUserId, signOut, useUser } from "@/Component/auth/session";
import { apiErrorMessage } from "@/Component/canvas-ui/errors";
import { useCallback, useEffect, useState } from "react";
import {
  createRoom,
  deleteRoom,
  joinRoom,
  listRooms,
  removeMember,
  updateRoom,
  type RoomEntry,
} from "@/Component/rooms/api";
import { cn } from "@/lib/utils";
import { useRouter } from "next/navigation";
import { useConfirm } from "@/Component/confirm/confirm";
import { useNotification } from "@/Component/notification/notification";
import { motion, AnimatePresence } from "motion/react";

// ShadCN UI Components
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import Link from "next/link";

// Icons
import {
  LogOut,
  DoorOpen,
  Loader2,
  Pencil,
  PlusCircle,
  Trash2,
} from "lucide-react";

export default function DashboardPage() {
  const [rooms, setRooms] = useState<RoomEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const router = useRouter();
  const { addNotification } = useNotification();
  const confirm = useConfirm();

  const showError = useCallback(
    (error: unknown, fallback: string) => {
      if (!isSignedOutError(error))
        addNotification("error", apiErrorMessage(error, fallback));
    },
    [addNotification],
  );
  const openRoom = (id: number) => router.push(`/canvas/${id}`);

  async function create(name: string) {
    setCreating(true);
    try {
      openRoom((await createRoom(name)).id);
    } catch (error) {
      showError(error, "The room could not be created.");
      setCreating(false);
    }
  }

  async function join(code: string) {
    setJoining(true);
    try {
      openRoom((await joinRoom(code)).id);
    } catch (error) {
      showError(error, "Joining failed. Try again.");
      setJoining(false);
    }
  }

  async function rename(room: RoomEntry, name: string) {
    try {
      await updateRoom(room.id, { name });
      setRooms((all) =>
        all.map((other) => (other.id === room.id ? { ...other, name } : other)),
      );
    } catch (error) {
      showError(error, "The room could not be renamed.");
    }
  }

  /** Owners delete the room for everyone. Others only leave it. */
  async function remove(room: RoomEntry) {
    const isOwner = room.role === "OWNER";
    if (
      !(await confirm(
        isOwner
          ? {
              title: `Delete "${room.name}"?`,
              description:
                "The room and everything drawn in it will be gone for everyone. This cannot be undone.",
              action: "Delete room",
              danger: true,
            }
          : {
              title: `Leave "${room.name}"?`,
              description: "You need the room's code to come back.",
              action: "Leave room",
              danger: true,
            },
      ))
    )
      return;
    try {
      if (isOwner) await deleteRoom(room.id);
      else await removeMember(room.id, getUserId()!);
      setRooms((all) => all.filter(({ id }) => id !== room.id));
      addNotification(
        "success",
        isOwner ? `Deleted "${room.name}".` : `You left "${room.name}".`,
      );
    } catch (error) {
      showError(error, "That did not work. Try again.");
    }
  }

  const handleLogout = async () => {
    if (await signOut())
      addNotification("success", "You have been logged out.");
    else
      addNotification(
        "error",
        "You are still logged in, as the server could not be reached. Try again.",
      );
  };

  useEffect(() => {
    listRooms()
      .then(setRooms)
      .catch((error) => showError(error, "Your rooms could not be loaded."))
      .finally(() => setLoading(false));
  }, [showError]);

  // --- RENDER ---
  return (
    <div className="min-h-screen bg-[#111111] text-[#E8E8E8] font-sans">
      <header className="fixed top-0 left-0 right-0 z-50 backdrop-blur-lg bg-[#111111]/80 border-b border-[#333333]">
        <div className="flex justify-between items-center max-w-7xl mx-auto px-6 h-16">
          <Link href={"/"}>
            <h1 className="text-xl font-bold text-white">
              SketchWiz Dashboard
            </h1>
          </Link>
          <UserMenu handleLogout={handleLogout} />
        </div>
      </header>

      <main className="pt-24 max-w-7xl mx-auto px-6">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: "easeOut" }}
        >
          <div className="flex flex-col md:flex-row items-start gap-8">
            <aside className="w-full md:w-1/3 md:sticky md:top-24 space-y-8">
              <ActionCard
                title="Create a Room"
                description="Start a new canvas. You can invite people later."
                label="Room name"
                placeholder="Physics homework"
                maxLength={50}
                buttonText="Create Room"
                loadingText="Creating..."
                isLoading={creating}
                onSubmit={create}
                Icon={PlusCircle}
              />
              <ActionCard
                title="Join a Room"
                description="Enter the code someone shared with you."
                label="Room code"
                placeholder="K7PM-4XQD"
                maxLength={20}
                inputClassName="font-mono uppercase tracking-widest placeholder:tracking-widest"
                buttonText="Join Room"
                loadingText="Joining..."
                isLoading={joining}
                onSubmit={join}
                Icon={DoorOpen}
              />
            </aside>

            <div className="w-full md:w-2/3">
              <Card className="bg-[#1C1C1C] border-[#333333]">
                <CardHeader>
                  <CardTitle className="text-white">Your Rooms</CardTitle>
                  <CardDescription>
                    Rooms you created or joined.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <RoomsTable
                    rooms={rooms}
                    isLoading={loading}
                    onOpen={openRoom}
                    onRename={rename}
                    onRemove={remove}
                  />
                </CardContent>
              </Card>
            </div>
          </div>
        </motion.div>
      </main>
    </div>
  );
}

// --- SUB-COMPONENTS ---

const UserMenu = ({ handleLogout }: { handleLogout: () => void }) => {
  const user = useUser();
  const confirm = useConfirm();
  const confirmLogout = async () => {
    if (
      await confirm({
        title: "Log out?",
        description: "Your rooms stay here for when you log in again.",
        action: "Log out",
      })
    ) {
      handleLogout();
    }
  };
  return (
    <div className="flex min-w-0 items-center gap-3">
      {user && (
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-indigo-500 text-sm font-semibold text-white"
          >
            {[...user.name][0]?.toUpperCase()}
          </span>
          <div className="min-w-0 leading-tight max-sm:hidden">
            <p className="max-w-48 truncate text-sm font-medium text-white">
              {user.name}
            </p>
            <p className="max-w-48 truncate text-xs text-zinc-400">
              {user.email}
            </p>
          </div>
        </div>
      )}
      <Button
        onClick={confirmLogout}
        variant="ghost"
        className="flex gap-2 hover:bg-[#1C1C1C] hover:text-white max-sm:px-2"
      >
        <LogOut />
        <span className="max-sm:sr-only">Log out</span>
      </Button>
    </div>
  );
};

interface ActionCardProps {
  title: string;
  description: string;
  label: string;
  placeholder: string;
  maxLength: number;
  inputClassName?: string;
  buttonText: string;
  loadingText: string;
  isLoading: boolean;
  onSubmit: (value: string) => void;
  Icon: React.ElementType;
}

const ActionCard = ({
  title,
  description,
  label,
  placeholder,
  maxLength,
  inputClassName,
  buttonText,
  loadingText,
  isLoading,
  onSubmit,
  Icon,
}: ActionCardProps) => {
  const [value, setValue] = useState("");
  return (
    <Card className="bg-[#1C1C1C] border-[#333333]">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-white">
          <Icon className="w-5 h-5" />
          {title}
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="space-y-6"
          onSubmit={(event) => {
            event.preventDefault();
            if (!isLoading && value.trim()) onSubmit(value.trim());
          }}
        >
          <Input
            type="text"
            aria-label={label}
            autoComplete="off"
            placeholder={placeholder}
            maxLength={maxLength}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            className={cn(
              "bg-[#111111] border-[#333333] focus-visible:ring-1 focus-visible:ring-offset-0 focus-visible:ring-[#00A3FF]",
              inputClassName,
            )}
          />
          <Button
            type="submit"
            disabled={isLoading || !value.trim()}
            className="w-full bg-[#00A3FF] hover:bg-[#00A3FF]/90 flex justify-center items-center gap-3"
          >
            {isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
            {isLoading ? loadingText : buttonText}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
};

const ROLE_NAMES = { OWNER: "Owner", EDITOR: "Can edit", VIEWER: "Can view" };

/** A name that its owner can change in place. */
const RoomName = ({
  room,
  onRename,
}: {
  room: RoomEntry;
  onRename: (room: RoomEntry, name: string) => void;
}) => {
  const [draft, setDraft] = useState<string | null>(null);
  if (draft === null)
    return (
      <span className="flex items-center gap-1">
        <span
          className="max-w-[30ch] truncate max-sm:max-w-[12ch]"
          title={room.name}
        >
          {room.name}
        </span>
        {room.role === "OWNER" && (
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Rename ${room.name}`}
            title="Rename"
            onClick={() => setDraft(room.name)}
            className="size-7 text-[#8a8a8a] hover:bg-white/10 hover:text-white"
          >
            <Pencil className="size-3.5" />
          </Button>
        )}
      </span>
    );
  const save = () => {
    const name = draft.trim();
    setDraft(null);
    if (name && name !== room.name) onRename(room, name);
  };
  return (
    <Input
      autoFocus
      aria-label="New name"
      maxLength={50}
      value={draft}
      onFocus={(event) => event.target.select()}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={save}
      onKeyDown={(event) => {
        if (event.key === "Enter") save();
        if (event.key === "Escape") setDraft(null);
      }}
      className="h-8 max-w-60 bg-[#111111] border-[#333333] text-white"
    />
  );
};

interface RoomsTableProps {
  rooms: RoomEntry[];
  isLoading: boolean;
  onOpen: (id: number) => void;
  onRename: (room: RoomEntry, name: string) => void;
  onRemove: (room: RoomEntry) => void;
}

const RoomsTable = ({
  rooms,
  isLoading,
  onOpen,
  onRename,
  onRemove,
}: RoomsTableProps) => {
  if (isLoading) {
    return (
      <div className="space-y-4">
        {[...Array(3)].map((_, i) => (
          <Skeleton key={i} className="h-12 w-full bg-[#333333]" />
        ))}
      </div>
    );
  }

  if (rooms.length === 0) {
    return (
      <div className="text-center py-12 text-[#b4b4b4]">
        <p className="font-semibold">No rooms yet.</p>
        <p className="text-sm mt-1">Create one, or join one with its code.</p>
      </div>
    );
  }

  return (
    <div className="border border-[#333333] rounded-lg">
      <Table>
        <TableHeader>
          <TableRow className="border-b-[#333333] hover:bg-transparent">
            <TableHead className="text-white">Room Name</TableHead>
            <TableHead className="text-white max-sm:hidden">Access</TableHead>
            <TableHead className="text-white max-sm:hidden">Created</TableHead>
            <TableHead>
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <AnimatePresence>
            {rooms.map((room) => {
              const removeLabel = room.role === "OWNER" ? "Delete" : "Leave";
              return (
                <motion.tr
                  key={room.id}
                  layout
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  transition={{ duration: 0.3 }}
                  className="border-b-0"
                >
                  <TableCell className="font-medium text-white">
                    <RoomName room={room} onRename={onRename} />
                  </TableCell>
                  <TableCell className="text-[#b4b4b4] max-sm:hidden">
                    {ROLE_NAMES[room.role]}
                  </TableCell>
                  <TableCell className="text-[#b4b4b4] max-sm:hidden">
                    {new Date(room.createdAt).toLocaleDateString()}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center justify-end gap-3">
                      <Button
                        onClick={() => onOpen(room.id)}
                        variant="ghost"
                        size="sm"
                        className="bg-blue-500 text-white hover:bg-[#00A3FF]/20 hover:text-white"
                      >
                        Open
                      </Button>
                      <Button
                        onClick={() => onRemove(room)}
                        variant="ghost"
                        size="icon"
                        aria-label={`${removeLabel} ${room.name}`}
                        title={removeLabel}
                        className="text-red-500 hover:bg-red-500/10 hover:text-red-400"
                      >
                        {room.role === "OWNER" ? (
                          <Trash2 className="h-4 w-4" />
                        ) : (
                          <LogOut className="h-4 w-4" />
                        )}
                      </Button>
                    </div>
                  </TableCell>
                </motion.tr>
              );
            })}
          </AnimatePresence>
        </TableBody>
      </Table>
    </div>
  );
};
