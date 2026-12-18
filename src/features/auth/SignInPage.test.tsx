import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { ProviderId } from "./providers";
import { SignInPage } from "./SignInPage";

function renderPage({
	providers = [],
	error,
	provider,
	previewTester = false,
	signInWith = vi.fn(async () => ({})),
}: {
	previewTester?: boolean;
	providers?: ProviderId[];
	error?: string;
	provider?: ProviderId;
	signInWith?: Parameters<typeof SignInPage>[0]["signInWith"];
} = {}) {
	render(
		<SignInPage
			redirect="/boards/b1"
			error={error}
			provider={provider}
			providers={providers}
			previewTester={previewTester}
			requestLink={vi.fn(async () => ({}))}
			signInWith={signInWith}
		/>,
	);
	return { signInWith };
}

describe("SignInPage providers", () => {
	it("shows no provider buttons when none are configured", () => {
		renderPage();

		expect(
			screen.getByRole("button", { name: "Email me a sign-in link" }),
		).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /Continue with/ })).toBeNull();
	});

	it("shows a button for each configured provider only", () => {
		renderPage({ providers: ["github"] });

		expect(
			screen.getByRole("button", { name: "Continue with GitHub" }),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Continue with Google" }),
		).toBeNull();
	});

	it("starts the provider's sign-in, coming back to the page asked for", async () => {
		const { signInWith } = renderPage({ providers: ["google", "github"] });

		await userEvent.click(
			screen.getByRole("button", { name: "Continue with Google" }),
		);

		expect(signInWith).toHaveBeenCalledWith({
			provider: "google",
			callbackURL: "/boards/b1",
			errorCallbackURL: "/sign-in?redirect=%2Fboards%2Fb1&provider=google",
		});
	});

	it("says so when the provider's sign-in can't start", async () => {
		renderPage({
			providers: ["google"],
			signInWith: vi.fn(async () => ({ error: { message: "" } })),
		});

		await userEvent.click(
			screen.getByRole("button", { name: "Continue with Google" }),
		);

		expect(await screen.findByRole("alert")).toHaveTextContent(
			"Couldn't start signing in with Google. Try again.",
		);
	});

	it("explains a provider sign-in that came back with an error", () => {
		renderPage({
			providers: ["github"],
			provider: "github",
			error: "access_denied",
		});

		expect(screen.getByRole("alert")).toHaveTextContent(
			"Signing in with GitHub didn't work. Try again, or get a link by email.",
		);
	});

	it.each(["account_not_linked", "unable_to_create_user"])(
		"explains that an unverified provider email can't sign in (%s)",
		(error) => {
			renderPage({ providers: ["github"], provider: "github", error });

			expect(screen.getByRole("alert")).toHaveTextContent(
				"GitHub hasn't verified that email address, so it can't sign you in. Get a link by email instead.",
			);
		},
	);

	it("keeps the magic-link messages for link errors", () => {
		renderPage({ error: "INVALID_TOKEN" });

		expect(screen.getByRole("alert")).toHaveTextContent(
			"That sign-in link has expired or was already used.",
		);
	});
});

describe("SignInPage preview tester", () => {
	const button = { name: "Sign in as preview tester" };

	it("has no tester button unless the deploy offers it", () => {
		renderPage();

		expect(screen.queryByRole("button", button)).toBeNull();
	});

	it("posts to the tester endpoint with only the page to land on", () => {
		renderPage({ previewTester: true });

		const form = screen.getByRole("button", button).closest("form");
		expect(form).toHaveAttribute("method", "post");
		expect(form).toHaveAttribute("action", "/api/preview/tester-sign-in");
		expect(form).toHaveFormValues({ redirect: "/boards/b1" });
	});
});

describe("SignInPage app mark", () => {
	const mark = () => document.querySelector('[data-slot="app-mark"]');

	it("shows the mark with the product name above Sign in, hidden from assistive tech", () => {
		renderPage();

		expect(mark()).toBeInTheDocument();
		expect(mark()).toHaveAttribute("aria-hidden", "true");
		expect(mark()?.parentElement).toHaveTextContent("TanStack Kanban");
		expect(
			screen.getByRole("heading", { level: 1, name: "Sign in" }),
		).toBeVisible();
	});

	it("keeps the mark above Check your email", async () => {
		renderPage();

		await userEvent.type(screen.getByLabelText("Email"), "ada@example.com");
		await userEvent.click(
			screen.getByRole("button", { name: "Email me a sign-in link" }),
		);

		expect(
			await screen.findByRole("heading", { name: "Check your email" }),
		).toBeVisible();
		expect(mark()).toBeInTheDocument();
	});
});

describe("SignInPage focus", () => {
	async function sendLink() {
		await userEvent.type(screen.getByLabelText("Email"), "ada@example.com");
		await userEvent.click(
			screen.getByRole("button", { name: "Email me a sign-in link" }),
		);
		return screen.findByRole("heading", { name: "Check your email" });
	}

	it("moves focus to Check your email once the link is sent", async () => {
		renderPage();

		expect(await sendLink()).toHaveFocus();
	});

	it("goes back to the email field, address kept, from Send another link", async () => {
		renderPage();
		await sendLink();

		await userEvent.click(
			screen.getByRole("button", { name: "Send another link" }),
		);

		expect(screen.getByLabelText("Email")).toHaveFocus();
		expect(screen.getByLabelText("Email")).toHaveValue("ada@example.com");
	});
});

describe("SignInPage provider buttons", () => {
	it("marks the provider being opened as busy and holds the others", async () => {
		renderPage({
			providers: ["google", "github"],
			signInWith: vi.fn(() => new Promise<never>(() => {})),
		});

		await userEvent.click(
			screen.getByRole("button", { name: "Continue with Google" }),
		);

		expect(
			screen.getByRole("button", { name: "Continue with Google" }),
		).toHaveAttribute("aria-busy", "true");
		expect(
			screen.getByRole("button", { name: "Continue with GitHub" }),
		).toBeDisabled();
	});
});
