import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { CheckIcon, ChevronsUpDownIcon, PlusIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu";
import {
	SidebarMenu,
	SidebarMenuButton,
	SidebarMenuItem,
	useSidebar,
} from "#/components/ui/sidebar";
import { NameDialog } from "#/features/templates/NameDialog";

import { rememberWorkspace } from "./remembered";
import { pageLeftBySwitching } from "./switching-pages";
import {
	currentWorkspaceIdQuery,
	switchWorkspace,
	useWorkspaces,
	workspacesQuery,
} from "./workspace-queries";
import { createWorkspaceFn } from "./workspaces.functions";

declare module "@tanstack/react-router" {
	interface HistoryState {
		/** The Workspace to switch to once this navigation goes ahead. */
		switchTo?: string;
	}
}

type Workspaces = NonNullable<ReturnType<typeof useWorkspaces>["all"]>;

/**
 * Keeps the cookie on the Workspace this tab switches to. Apart from the
 * switcher, which a phone only mounts while its sheet is open.
 */
export function RememberWorkspace() {
	const current = useWorkspaces().current?.id;
	useEffect(() => {
		if (current) rememberWorkspace(current);
	}, [current]);
	return null;
}

/**
 * The sidebar's Workspace switcher. `prepare` loads a Workspace's lists, so
 * the page changes to them at once and never shows another Workspace's.
 */
export function WorkspaceSwitcher({
	prepare,
}: {
	prepare: (workspaceId: string) => Promise<unknown>;
}) {
	const { all, current } = useWorkspaces();
	const router = useRouter();
	const queryClient = useQueryClient();
	const { setOpenMobile } = useSidebar();
	/** The Workspace picked last: lists that load later don't win over it. */
	const picked = useRef("");

	async function switchTo(workspaceId: string) {
		picked.current = workspaceId;
		const held = queryClient.getQueryData(currentWorkspaceIdQuery.queryKey);
		if (workspaceId === held) return;
		try {
			await prepare(workspaceId);
		} catch {
			toast.error("Couldn't switch workspace. Try again.");
			return;
		}
		if (picked.current !== workspaceId) return;
		setOpenMobile(false);
		const away = pageLeftBySwitching(router.state.location.pathname);
		if (!away) {
			switchWorkspace(queryClient, workspaceId);
			return;
		}
		// Switch once leaving is certain: unsaved text can keep the User here.
		// The mark tells this navigation from a later one to the same page.
		const stop = router.subscribe("onBeforeLoad", ({ toLocation }) => {
			stop();
			if (toLocation.state.switchTo === workspaceId) {
				switchWorkspace(queryClient, workspaceId);
			}
		});
		await router.navigate({
			to: away,
			state: (state) => ({ ...state, switchTo: workspaceId }),
		});
	}

	const create = useMutation({
		mutationFn: (name: string) => createWorkspaceFn({ data: { name } }),
		onSuccess: async (made) => {
			// A read under way may not have it.
			await queryClient.cancelQueries(workspacesQuery);
			queryClient.setQueryData(workspacesQuery.queryKey, (held) => [
				...(held ?? []),
				made,
			]);
			await switchTo(made.id);
		},
	});

	if (!all || !current) return null;
	return (
		<WorkspaceMenu
			workspaces={all}
			current={current}
			onSwitch={(id) => void switchTo(id)}
			onCreate={async (name) => {
				await create.mutateAsync(name);
			}}
		/>
	);
}

/**
 * The current Workspace's initial and name, opening the list of them all and
 * Create workspace. In the collapsed rail only the initial shows.
 */
export function WorkspaceMenu({
	workspaces,
	current,
	onSwitch,
	onCreate,
}: {
	workspaces: Workspaces;
	current: Workspaces[number];
	onSwitch: (workspaceId: string) => void;
	onCreate: (name: string) => Promise<void>;
}) {
	const { state, isMobile } = useSidebar();
	const beside = state === "collapsed" && !isMobile;
	const [creating, setCreating] = useState(false);
	const trigger = useRef<HTMLButtonElement>(null);
	/** The menu closing must not take focus back from the dialog it opened. */
	const opensDialog = useRef(false);

	return (
		<SidebarMenu>
			<SidebarMenuItem>
				<DropdownMenu>
					<DropdownMenuTrigger asChild>
						<SidebarMenuButton
							ref={trigger}
							data-slot="current-workspace"
							title={current.name}
							className="h-11 md:h-9"
						>
							<Initial name={current.name} />
							<span className="truncate font-medium group-data-[collapsible=icon]:sr-only">
								<span className="sr-only">Workspace: </span>
								{current.name}
							</span>
							<ChevronsUpDownIcon
								aria-hidden="true"
								className="ml-auto group-data-[collapsible=icon]:hidden"
							/>
						</SidebarMenuButton>
					</DropdownMenuTrigger>
					<DropdownMenuContent
						side={beside ? "right" : "bottom"}
						align="start"
						className="min-w-56"
						onCloseAutoFocus={(event) => {
							if (opensDialog.current) event.preventDefault();
							opensDialog.current = false;
						}}
					>
						{workspaces.map((workspace) => (
							<DropdownMenuItem
								key={workspace.id}
								aria-current={workspace.id === current.id || undefined}
								className="min-h-11 md:min-h-8"
								onSelect={() => onSwitch(workspace.id)}
							>
								<Initial name={workspace.name} />
								<span className="min-w-0 max-w-56 truncate">
									{workspace.name}
								</span>
								{workspace.id === current.id && (
									<CheckIcon aria-hidden="true" className="ml-auto" />
								)}
							</DropdownMenuItem>
						))}
						<DropdownMenuSeparator />
						<DropdownMenuItem
							className="min-h-11 md:min-h-8"
							onSelect={() => {
								opensDialog.current = true;
								setCreating(true);
							}}
						>
							<PlusIcon aria-hidden="true" />
							Create workspace
						</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
				<NameDialog
					open={creating}
					onOpenChange={setCreating}
					onCloseAutoFocus={(event) => {
						event.preventDefault();
						trigger.current?.focus();
					}}
					title="Create workspace"
					description="A new, empty place for boards and templates."
					nameLabel="Name"
					submitLabel="Create"
					failed="Couldn't create the workspace. Try again."
					onSubmit={onCreate}
				/>
			</SidebarMenuItem>
		</SidebarMenu>
	);
}

function Initial({ name }: { name: string }) {
	// By code points, so an emoji isn't cut in half.
	const [initial = ""] = name;
	return (
		<span
			aria-hidden="true"
			className="flex size-6 shrink-0 items-center justify-center rounded-md bg-primary font-semibold text-primary-foreground text-xs"
		>
			{initial.toUpperCase()}
		</span>
	);
}
