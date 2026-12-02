<?php
/**
 * Uninstall AgentHandel.
 *
 * Flushes rewrite rules so the well-known and llms.txt routes are dropped.
 * Does not delete store products, orders, pages, or customers.
 *
 * @package AgentHandel
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

if ( ! defined( 'WP_UNINSTALL_PLUGIN' ) ) {
	exit;
}

flush_rewrite_rules();
