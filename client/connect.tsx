import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { useRpc } from "@getpaseo/plugin/client";
import { copyText } from "@getpaseo/plugin/client/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Linking, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { listRpc, prepareRpc, connectRpc } from "../shared/repositories";

type Item = { id: string; url: string; path: string; publicKey: string; fingerprint: string; status: "pending" | "connected" };
export function GitConnect({ theme, layout }: PluginScreenProps) {
  const list = useRpc(listRpc), prepare = useRpc(prepareRpc), connect = useRpc(connectRpc);
  const queryClient = useQueryClient();
  const [url, setUrl] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [notice, setNotice] = useState("");
  const items = useQuery({ queryKey: ["git-connect-repositories"], queryFn: () => list({}) });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["git-connect-repositories"] });
  const create = useMutation({ mutationFn: prepare, onSuccess: async d => { setSelected(d.id); setConfirmed(false); await refresh(); } });
  const finish = useMutation({ mutationFn: connect, onSuccess: async () => { setNotice("Repository connected and workspace opened."); await refresh(); } });
  const active = items.data?.items.find(i => i.id === selected);
  const busy = create.isPending || finish.isPending;
  const text = { color: theme.colors.foreground };
  const button = { backgroundColor: theme.colors.accent, padding: 12, borderRadius: 6, opacity: busy ? 0.6 : 1 };
  function action(label: string, fn: () => void, disabled = false) { return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled || busy} onPress={fn} style={[button, { opacity: disabled || busy ? 0.5 : 1 }]}><Text style={{ color: theme.colors.accentForeground }}>{label}</Text></Pressable>; }
  async function copy(value: string) { try { await copyText(value); setNotice("Public key copied."); } catch { setNotice("Copy failed. Select the key and copy it manually."); } }
  function select(item: Item) { setSelected(item.id); setConfirmed(false); setNotice(""); finish.reset(); }
  return <ScrollView style={{ backgroundColor: theme.colors.surface0 }} contentContainerStyle={{ padding: layout.compact ? 16 : 24, gap: 14 }} keyboardShouldPersistTaps="handled">
    <Text style={[text, { fontSize: 22, fontWeight: "bold" }]}>Connect a private Git repository</Text>
    <Text style={text}>Keys and code are created on the host selected in this screen. Supports GitHub and GitLab SSH URLs.</Text>
    <TextInput value={url} onChangeText={setUrl} autoCapitalize="none" autoCorrect={false} placeholder="git@github.com:owner/repo.git" placeholderTextColor={theme.colors.foregroundMuted} style={{ color: theme.colors.foreground, borderColor: theme.colors.border, borderWidth: 1, padding: 12, borderRadius: 6 }} />
    {action(create.isPending ? "Generating…" : "Generate deploy key", () => { setNotice(""); create.mutate({ url: url.trim() }); }, !url.trim())}
    {items.isLoading && <Text style={text}>Loading…</Text>}
    {items.data && items.data.items.length > 0 && <Text style={[text, { fontWeight: "bold" }]}>Repositories on this host</Text>}
    {items.data?.items.map(item => <Pressable key={item.id} onPress={() => select(item)} accessibilityRole="button" style={{ padding: 10, borderWidth: 1, borderColor: theme.colors.border, borderRadius: 6 }}><Text style={text}>{item.url} — {item.status}{item.id === selected ? " ✓" : ""}</Text></Pressable>)}
    {active && <View style={{ gap: 12 }}>
      <Text style={[text, { fontWeight: "bold", fontSize: 18 }]}>1. Add this deploy key to the repository</Text>
      <Text style={text}>In the repository settings add the public key below. Enable write access only if you want to push. Never paste the private key into chat.</Text>
      <Text selectable style={text}>{active.publicKey}</Text>
      {action("Copy public key", () => { void copy(active.publicKey); })}
      <Text style={[text, { fontWeight: "bold", fontSize: 18 }]}>2. Verify the SSH server</Text>
      <Text style={text}>Compare this Ed25519 fingerprint with the official SSH host key fingerprints for {active.url.includes("github.com") ? "GitHub" : "GitLab"}. Do not continue if they differ.</Text>
      <Text selectable style={text}>{active.fingerprint}</Text>
      {action("Open official fingerprints", () => { const link = active.url.includes("github.com") ? "https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/githubs-ssh-key-fingerprints" : "https://docs.gitlab.com/user/gitlab_com/#ssh-host-keys-fingerprints"; void Linking.openURL(link).catch(() => setNotice("Could not open the link.")); })}
      {active.status === "pending" && action(confirmed ? "✓ Fingerprint matches" : "Confirm fingerprint matches", () => setConfirmed(!confirmed))}
      {action(finish.isPending ? "Connecting…" : active.status === "connected" ? "Open workspace" : "Connect repository", () => { setNotice(""); finish.mutate({ id: active.id, fingerprint: active.fingerprint }); }, active.status === "pending" && !confirmed)}
      <Text selectable style={text}>Checkout: {active.path}</Text>
    </View>}
    {!!notice && <Text style={text}>{notice}</Text>}
    {!!(create.error || finish.error || items.error) && <Text selectable style={{ color: theme.colors.foreground }}>Error: {String((create.error || finish.error || items.error)?.message || "Unknown error")}</Text>}
    <Text style={{ color: theme.colors.foregroundMuted }}>The key is accessible to processes with the daemon user's file permissions, including agents. Removing the project does not revoke the deploy key.</Text>
  </ScrollView>;
}
