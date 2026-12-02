=== AgentHandel ===
Contributors: linespotting
Stable tag: 1.0.0
Requires at least: 6.4
Tested up to: 6.7
Requires PHP: 8.0
License: Apache-2.0
License URI: https://www.apache.org/licenses/LICENSE-2.0

Draft WooCommerce binding for catalog search, shipping quotes, and checkout handoff. Does not create an order.

== Description ==

AgentHandel is a free draft reference binding of the AgentHandel Standard (SACP 1.0.0-draft) for WordPress and WooCommerce. It is not a ranking and it is not submitted to a directory. It is not submitted to WordPress.org.

The plugin does not create an order and it does not charge a card. Checkout prepare never calls wc_create_order, never charges a card, and never calls a Swish or BankID API. payment_handoff is the names swish and bankid only.

No remote calls home. No telemetry.

The draft defines no response schema. id and name are binding fields because a row needs them. Product fields in this binding are id, name, price, stock, attributes, and gtin. Shipping options are name and price only. A shipping amount is an empty string when the method has no numeric flat cost. The binding does not invent a rate. It reads a numeric flat cost from the matching zone method and does not call a carrier.

GTIN is read only from WC_Product::get_global_unique_id or post meta _global_unique_id. The value is an empty string when both are missing. The SKU is never placed in gtin.

The draft lists three names and this binding answers all three with one document. It does not change the spec. The names are /.well-known/sacp.json, /.well-known/agent-commerce, and /.well-known/sacp. The same JSON is also served at GET /wp-json/agent-commerce/v1/discovery.

The binding adds endpoints.catalog_product because the OpenAPI skeleton has the route and the example omits it.

Discovery still returns HTTP 200 when WooCommerce is missing. Catalog search then returns an empty products array with HTTP 200. Shipping quotes return an empty options array. WooCommerce must be active before catalog routes return products.

If country is omitted, WooCommerce zone matching receives an empty country. No rate is invented.

MCP is JSON-RPC 2.0 at POST /wp-json/agent-commerce/v1/mcp. Implemented methods are initialize, tools/list, and tools/call. Any other method returns JSON-RPC error -32601. tools/call wraps the same four operations and returns MCP content text that is the JSON result. Tools do not mutate orders.

/llms.txt is a short text answer: what the binding does, the discovery path, and that checkout does not create an order.

Privacy policy: https://linespotting.com/privacy-policy/

== Installation ==

The steps for every system are in Frequently Asked Questions, under the question INSTALLATION.

The plugin folder must end up in wp-content/plugins/agenthandel. Pretty permalinks must be saved once so the well-known rewrites register. Activation also flushes rewrite rules. Apache and nginx need to pass /.well-known/ and /llms.txt to index.php.

== Frequently Asked Questions ==

= INSTALLATION =

**INSTALLATION**

The plugin folder must end up in wp-content/plugins/agenthandel. Pretty permalinks must be saved once so the well-known rewrites register. Apache and nginx need to pass /.well-known/ and /llms.txt to index.php. WooCommerce must be active before catalog routes return products.

Shared steps on every system: install PHP 8 and WordPress, copy the plugin directory, activate, visit Settings, Permalinks, and save. Activation flushes rewrite rules. On Apache, saving permalinks once also writes the root rewrite file that sends these requests to index.php. Nginx must use its WordPress try_files rule for /.well-known/ and /llms.txt, or an equivalent fall-through to index.php. A rule that serves .well-known as a real directory and stops there will not reach the plugin.

WordPress admin upload: open Plugins, Add New, Upload Plugin, install a zip whose top folder is agenthandel, then activate. Then open Settings, Permalinks, and save.

WP-CLI, from the WordPress directory:

wp plugin activate woocommerce

wp plugin activate agenthandel

wp rewrite flush

Docker Compose. Copy the plugin in first. Replace wordpress with the Compose service name. The path below is the document root of the official WordPress image. WP-CLI must already be on the PATH in that container:

docker compose cp agenthandel wordpress:/var/www/html/wp-content/plugins/agenthandel

docker compose exec wordpress wp plugin activate agenthandel --allow-root

docker compose exec wordpress wp rewrite flush --allow-root

Debian, Ubuntu, and Linux Mint. php-cli and unzip are the packages. The installed PHP must be 8 or newer:

sudo apt-get install -y php-cli unzip

Fedora, RHEL, AlmaLinux, and Rocky Linux. php-cli and unzip are the packages. The php-cli package must be PHP 8. If the platform module stream is older, enable that platform's PHP 8 stream first, then run:

sudo dnf install -y php-cli unzip

openSUSE. unzip is the archive package. The PHP 8 interpreter package is commonly php8. If that name is not in the release repos, install the PHP 8 package the release provides instead:

sudo zypper install php8 unzip

Arch Linux and Manjaro:

sudo pacman -S --needed php unzip

Alpine, as root, with the community repository enabled. The php package must be PHP 8:

apk add php unzip

Windows: install PHP 8 and WordPress, copy the plugin directory to wp-content/plugins/agenthandel, activate, then visit Settings, Permalinks, and save. From the WordPress directory in PowerShell, when WP-CLI is installed:

wp plugin activate agenthandel

macOS, with Homebrew. The php formula is PHP 8:

brew install php

Then copy the plugin directory, activate, and save permalinks.

= Does this plugin create an order or charge a card? =

No. Checkout prepare returns a checkout URL and add-to-cart URLs. It does not create an order and it does not charge a card. It never calls wc_create_order, never charges a card, and never calls a Swish or BankID API. payment_handoff is the names swish and bankid only.

= Which discovery names does this binding answer? =

The draft lists three names and this binding answers all three with one document. It does not change the spec. The names are /.well-known/sacp.json, /.well-known/agent-commerce, and /.well-known/sacp. The same JSON is served at GET /wp-json/agent-commerce/v1/discovery. The binding adds endpoints.catalog_product because the OpenAPI skeleton has the route and the example omits it.

= Does the draft define a response schema? =

No. The draft defines no response schema. id and name are binding fields because a row needs them. Product fields in this binding are id, name, price, stock, attributes, and gtin. Shipping options are name and price only. A shipping amount is an empty string when the method has no numeric flat cost. This binding does not invent a rate.

= Where does the GTIN come from? =

Only from WC_Product::get_global_unique_id or the meta key _global_unique_id. The value is an empty string when both are missing. The SKU is never copied into gtin.

= What if WooCommerce is not active? =

Discovery still returns HTTP 200. Catalog search returns an empty products array with HTTP 200. Shipping quotes return an empty options array. Catalog routes return products only after WooCommerce is active.

= Is this plugin a directory listing or a ranking? =

No. It is a free draft reference. It is not a ranking and it is not submitted to a directory. It is not submitted to WordPress.org. It does not claim a download ranking. Uninstall flushes rewrite rules and does not delete store products.

= Does the Shopify reference claim Swish? =

No. Shopify does not claim Swish. That reference lives in plugins/shopify/agenthandel and its install details are in that folder's README. It does not create an order and it does not charge a card.

== Changelog ==

= 1.0.0 =
* Initial draft binding. Catalog search, product, shipping quote, checkout handoff, discovery, llms.txt, and MCP. No order creation and no card charge.
