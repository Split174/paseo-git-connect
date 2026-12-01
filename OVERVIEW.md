# Git connect

Git connect connects a private GitHub or GitLab repository to a Paseo host using an SSH deploy key. It generates a separate key for each connection, displays the public key for you to add to the repository, and clones the repository after you verify the SSH server fingerprint. It then opens a workspace for the checkout.

Select the intended host in the plugin screen. Enter a GitHub or GitLab SSH URL, add the displayed key in the repository's settings, verify the displayed fingerprint against the provider's published fingerprint, and connect. Grant write access to the deploy key only if you want to push. A successful connection verifies read access, not write access.

Requires Paseo 0.13.2 or newer and Git, OpenSSH `ssh`, `ssh-keygen` and `ssh-keyscan` on a Linux or macOS daemon host. SSH must be able to reach GitHub or GitLab on port 22. Custom Git servers, HTTPS, SSH proxies and alternative ports are not supported.

The private key, pinned host key and connection metadata are stored under the daemon's Paseo home in `git-connect/`. Repositories are cloned under the daemon user's home in `paseo-repositories/`. Use persistent storage for both directories in Docker. The plugin contacts the Git provider to retrieve its host key and clone the repository. The public key is shown in the app but must be added to the provider manually.

Plugins run as trusted code. Agents or other processes with access to the daemon user's files may read or use the private key. The key is not protected from those processes. The plugin does not revoke keys at the provider or automatically delete keys and clones. Revoke a deploy key in the provider's repository settings when it is no longer needed. Agent providers may receive repository content when you ask agents to work on the project.
