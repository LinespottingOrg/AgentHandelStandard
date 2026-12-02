<?php
/**
 * Plugin Name: AgentHandel
 * Plugin URI: https://sacp.linespotting.com/plugins/
 * Description: Draft AgentHandel Standard binding for WooCommerce. Catalog search, shipping quotes, and checkout handoff. Does not create an order and does not charge a card.
 * Version: 1.0.0
 * Requires at least: 6.4
 * Requires PHP: 8.0
 * Author: LineSpotting AB
 * License: Apache-2.0
 * License URI: https://www.apache.org/licenses/LICENSE-2.0
 * Text Domain: agenthandel
 * Requires Plugins: woocommerce
 *
 * @package AgentHandel
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'AGENTHANDEL_VERSION', '1.0.0' );
define( 'AGENTHANDEL_FILE', __FILE__ );

require_once __DIR__ . '/includes/class-agenthandel.php';

/**
 * Boot the binding after WordPress has loaded active plugins.
 */
function agenthandel_bootstrap() {
	AgentHandel::instance();
}

add_action( 'plugins_loaded', 'agenthandel_bootstrap' );

register_activation_hook( __FILE__, array( 'AgentHandel', 'activate' ) );
register_deactivation_hook( __FILE__, array( 'AgentHandel', 'deactivate' ) );
