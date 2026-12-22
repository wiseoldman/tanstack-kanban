// Proves the shadcn components render and the Radix-backed ones open in
// this setup, independently of any feature that uses them.
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { cn } from "cn";
import { describe, expect, it, onTestFinished, vi } from "vitest";

import { Avatar, AvatarFallback } from "./avatar";
import { Badge } from "./badge";
import { Button } from "./button";
import { Calendar } from "./calendar";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "./card";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
	DialogTrigger,
} from "./dialog";
import { Input } from "./input";
import { Label } from "./label";
import { Separator } from "./separator";
import {
	Sidebar,
	SidebarContent,
	SidebarMenu,
	SidebarMenuButton,
	SidebarMenuItem,
	SidebarProvider,
} from "./sidebar";
import { Switch } from "./switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./tabs";
import { Textarea } from "./textarea";

describe("shadcn components", () => {
	it("render the simple controls", () => {
		render(
			<>
				<Button>Save</Button>
				<Label htmlFor="title">Title</Label>
				<Input id="title" />
				<Textarea aria-label="Description" />
				<Badge>Bug</Badge>
				<Separator />
				<Avatar>
					<AvatarFallback>PH</AvatarFallback>
				</Avatar>
				<Switch aria-label="Compact" />
				<Card>
					<CardHeader>
						<CardTitle>Kitchen renovation</CardTitle>
						<CardDescription>3 Columns</CardDescription>
					</CardHeader>
					<CardContent>Body</CardContent>
				</Card>
			</>,
		);

		expect(screen.getByRole("button", { name: "Save" })).toBeVisible();
		expect(screen.getByLabelText("Title")).toBeVisible();
		expect(screen.getByRole("textbox", { name: "Description" })).toBeVisible();
		expect(screen.getByText("Bug")).toBeVisible();
		expect(screen.getByText("PH")).toBeVisible();
		expect(screen.getByRole("switch", { name: "Compact" })).toBeVisible();
		expect(screen.getByText("Kitchen renovation")).toBeVisible();
		expect(
			screen.getByText("Body").closest('[data-slot="card"]'),
		).toBeVisible();
	});

	it("open a dialog from its trigger", async () => {
		render(
			<Dialog>
				<DialogTrigger asChild>
					<Button>New card</Button>
				</DialogTrigger>
				<DialogContent>
					<DialogTitle>New card</DialogTitle>
					<DialogDescription>Add a card to the column.</DialogDescription>
				</DialogContent>
			</Dialog>,
		);

		await userEvent.click(screen.getByRole("button", { name: "New card" }));

		expect(screen.getByRole("dialog", { name: "New card" })).toBeVisible();
	});

	it("switch tabs", async () => {
		render(
			<Tabs defaultValue="profile">
				<TabsList>
					<TabsTrigger value="profile">Profile</TabsTrigger>
					<TabsTrigger value="labels">Labels</TabsTrigger>
				</TabsList>
				<TabsContent value="profile">Profile settings</TabsContent>
				<TabsContent value="labels">Label settings</TabsContent>
			</Tabs>,
		);

		await userEvent.click(screen.getByRole("tab", { name: "Labels" }));

		expect(screen.getByRole("tab", { name: "Labels" })).toHaveAttribute(
			"aria-selected",
			"true",
		);
		expect(screen.getByText("Label settings")).toBeVisible();
	});

	it("render a month whose weeks start on Monday", () => {
		render(<Calendar mode="single" month={new Date(2026, 11)} />);

		const month = screen.getByRole("grid", { name: "December 2026" });
		// The weekday row is aria-hidden, as each day's name has its weekday.
		const [weekdays, firstWeek] = within(month).getAllByRole("row", {
			hidden: true,
		});
		expect(weekdays).toHaveTextContent(/^MoTuWeThFrSaSu$/);
		// 1 December 2026 is a Tuesday, so its week opens with 30 November.
		expect(firstWeek).toHaveTextContent(/^30123456$/);
		expect(
			within(month).getByRole("button", { name: /December 31st, 2026/ }),
		).toBeVisible();
	});

	it("report the day picked in a calendar", async () => {
		const onSelect = vi.fn();
		render(
			<Calendar mode="single" month={new Date(2026, 11)} onSelect={onSelect} />,
		);

		await userEvent.click(
			screen.getByRole("button", { name: /December 15th, 2026/ }),
		);

		expect(onSelect).toHaveBeenCalledOnce();
		expect(onSelect.mock.calls[0][0]).toEqual(new Date(2026, 11, 15));
	});

	it("keep a calendar's days in place when its parent re-renders", () => {
		const month = new Date(2026, 11);
		const { rerender } = render(<Calendar mode="single" month={month} />);
		const day = screen.getByRole("button", { name: /December 15th, 2026/ });

		rerender(
			<Calendar
				mode="single"
				month={month}
				selected={new Date(2026, 11, 15)}
			/>,
		);

		expect(screen.getByRole("button", { name: /December 15th, 2026/ })).toBe(
			day,
		);
	});

	it("render a sidebar menu", () => {
		// jsdom has no matchMedia, which the sidebar's useIsMobile reads.
		vi.stubGlobal("matchMedia", (query: string) => ({
			matches: false,
			media: query,
			addEventListener: () => {},
			removeEventListener: () => {},
		}));
		onTestFinished(() => {
			vi.unstubAllGlobals();
		});

		render(
			<SidebarProvider>
				<Sidebar>
					<SidebarContent>
						<SidebarMenu>
							<SidebarMenuItem>
								<SidebarMenuButton>Roadmap</SidebarMenuButton>
							</SidebarMenuItem>
						</SidebarMenu>
					</SidebarContent>
				</Sidebar>
			</SidebarProvider>,
		);

		expect(screen.getByRole("button", { name: "Roadmap" })).toBeVisible();
	});
});

// The components merge a caller's className with their own through `cn`
// (npm `cn`, shadcn's clsx + tailwind-merge replacement), so a caller's
// Tailwind class wins over a conflicting default instead of both applying.
describe("class merging", () => {
	it("lets a later Tailwind class override a conflicting earlier one", () => {
		expect(cn("px-2 text-sm", false, undefined, "px-4")).toBe("text-sm px-4");
	});

	it("replaces a component's default classes with the caller's", () => {
		render(<Button className="rounded-none px-6">Save</Button>);

		const classes = screen.getByRole("button", { name: "Save" }).classList;
		expect(classes).toContain("px-6");
		expect(classes).toContain("rounded-none");
		expect(classes).not.toContain("px-2.5");
		expect(classes).not.toContain("rounded-lg");
		expect(classes).toContain("h-8");
	});
});
