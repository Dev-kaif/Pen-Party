import {
  queryOptions,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import {
  getInviteCodes,
  getRoom,
  listMembers,
  listRooms,
  type RoomEntry,
} from "./api";

export const roomsQuery = queryOptions({
  queryKey: ["rooms"],
  queryFn: listRooms,
});
export const inviteQuery = (id: number) =>
  queryOptions({
    queryKey: ["room", id, "invite"],
    queryFn: () => getInviteCodes(id),
  });
export const membersQuery = (id: number) =>
  queryOptions({
    queryKey: ["room", id, "members"],
    queryFn: () => listMembers(id),
  });
/** Says what someone may do, so opening a canvas always asks again. */
export const roomQuery = (id: string) =>
  queryOptions({
    queryKey: ["room", Number(id), "details"],
    queryFn: () => getRoom(id),
    staleTime: 0,
    retry: false,
  });

/** Changes what is remembered, unless an older answer is still on its way. */
export async function update<T>(
  client: QueryClient,
  { queryKey }: { queryKey: readonly unknown[] },
  change: (before: T) => T,
) {
  await client.cancelQueries({ queryKey });
  client.setQueryData<T>(queryKey, (before) => before && change(before));
}

/**
 * Something about what is on a canvas. It is loaded again only once the canvas
 * was edited. Until then, or if that fails, the last one is shown.
 */
export function useCanvasQuery<T>(
  room: RoomEntry,
  kind: string,
  load: (id: number) => Promise<T>,
) {
  const client = useQueryClient();
  const all = ["room", room.id, kind];
  const { data, isError } = useQuery({
    queryKey: [...all, room.editedAt],
    queryFn: async () => {
      const next = await load(room.id);
      // Older versions are of no more use.
      client.removeQueries({
        queryKey: all,
        type: "inactive",
        predicate: ({ queryKey }) => queryKey[3] !== room.editedAt,
      });
      return next;
    },
    staleTime: Infinity,
  });
  const last = () =>
    client
      .getQueriesData<T>({ queryKey: all })
      .map(([, older]) => older)
      .filter((older) => older !== undefined)
      .at(-1);
  return { data: data ?? last(), isError };
}
