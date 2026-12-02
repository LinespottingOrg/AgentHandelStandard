# AgentHandel Shopify reference

Free draft binding of the AgentHandel Standard (SACP) for one Shopify shop. License: Apache-2.0.

This process answers discovery, catalog search, a single product, shipping quotes, checkout handoff, and MCP. It does not create orders and it does not charge a card. Checkout prepare does not call checkout creation. It returns a public cart permalink, or the shop checkout URL when the cart has no variant ids.

`payment_handoff` is an empty array because this binding does not claim Swish or BankID.

`shopify.app.toml` is a scaffold. The merchant creates a custom app in the shop admin, enables the Admin API scopes `read_products` and `read_shipping`, installs that app, and copies the Admin API access token into `.env`. This folder does not ship a client secret. `SHOPIFY_SHOP` is the myshopify host only.

Missing shop or token: catalog and shipping return empty arrays, and `checkout_url` is null. The server never invents a product or a shipping rate. A GTIN is the variant barcode only. An empty barcode is an empty GTIN. A SKU is never a GTIN.

Privacy: https://linespotting.com/privacy-policy/

**INSTALLATION**

Install Node.js 20 or newer. Copy `.env.example` to `.env`. Set `SHOPIFY_SHOP` to the myshopify host and `SHOPIFY_ADMIN_TOKEN` to the custom app Admin API token. Start the server with `node server.mjs`. It listens on port 8790 unless `PORT` is set. Then request the discovery document.

### Windows PowerShell

Install Node.js 20 or newer from the Node.js site, then:

```
cd "C:\Users\User\Dropbox\aiprojekt\Domain\sacp.linespotting.com\plugins\shopify\agenthandel"
Copy-Item .env.example .env
```

Edit `.env` and set the shop host and token. Then:

```
node server.mjs
```

In a second PowerShell window:

```
curl.exe http://127.0.0.1:8790/.well-known/sacp
```

### macOS

Install Node.js 20 or newer, then open Terminal in the directory that contains `server.mjs`:

```
cd "/path/to/plugins/shopify/agenthandel"
cp .env.example .env
```

Edit `.env` and set the shop host and token. Then:

```
node server.mjs
```

In a second terminal:

```
curl http://127.0.0.1:8790/.well-known/sacp
```

### Linux

Install Node.js 20 or newer, change to the directory that contains `server.mjs`, copy `.env.example` to `.env`, set the shop host and token, run `node server.mjs`, then curl the well-known URL.

#### Debian / Ubuntu

```
sudo apt-get update
sudo apt-get install -y ca-certificates curl
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs
cd "/path/to/plugins/shopify/agenthandel"
cp .env.example .env
```

Edit `.env` and set the shop host and token. Then:

```
node server.mjs
```

In a second shell:

```
curl http://127.0.0.1:8790/.well-known/sacp
```

#### Fedora

```
sudo dnf install -y nodejs
cd "/path/to/plugins/shopify/agenthandel"
cp .env.example .env
```

Edit `.env` and set the shop host and token. Node must be 20 or newer. Then:

```
node server.mjs
```

In a second shell:

```
curl http://127.0.0.1:8790/.well-known/sacp
```

#### Arch

```
sudo pacman -Sy --noconfirm nodejs npm
cd "/path/to/plugins/shopify/agenthandel"
cp .env.example .env
```

Edit `.env` and set the shop host and token. Then:

```
node server.mjs
```

In a second shell:

```
curl http://127.0.0.1:8790/.well-known/sacp
```

#### Alpine

```
sudo apk add --no-cache nodejs npm
cd "/path/to/plugins/shopify/agenthandel"
cp .env.example .env
```

Edit `.env` and set the shop host and token. Then:

```
node server.mjs
```

In a second shell:

```
curl http://127.0.0.1:8790/.well-known/sacp
```

### Docker

The image is `node:22-alpine` with no extra packages. The process inside the container does not create orders. Build and run from this folder after `.env` exists. The token stays in the env file and is not copied into the image.

```
docker build -t agenthandel-shopify .
docker run --rm -p 8790:8790 --env-file .env agenthandel-shopify
```

Then:

```
curl http://127.0.0.1:8790/.well-known/sacp
```

`node server.mjs --self-test` checks discovery offline. It does not listen and it does not call the network.
