type Reply = { granted: boolean; canAskAgain: boolean };

/**
 * Ask for a system permission. After a "Don't allow" the system stops showing its prompt, so once
 * a permission is `blocked` the next tap opens the app's page in the system settings instead
 * (unless it was allowed there in the meantime).
 */
export async function askPermission(
	request: () => Promise<Reply>,
	wasBlocked: boolean,
	openSettings: () => void,
): Promise<{ granted: boolean; blocked: boolean }> {
	const { granted, canAskAgain } = await request().catch(() => ({ granted: false, canAskAgain: true }));
	const blocked = !granted && !canAskAgain;
	if (blocked && wasBlocked) openSettings();
	return { granted, blocked };
}
