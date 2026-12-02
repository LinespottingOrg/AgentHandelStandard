<?php
/**
 * Draft SACP binding. No remote calls, no telemetry, no order creation.
 *
 * @package AgentHandel
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * REST, MCP, and well-known routes for the AgentHandel draft.
 */
class AgentHandel {

	/**
	 * Singleton.
	 *
	 * @var self|null
	 */
	private static $instance = null;

	/**
	 * Wire hooks.
	 */
	private function __construct() {
		add_action( 'init', array( $this, 'register_rewrites' ) );
		add_filter( 'query_vars', array( $this, 'query_vars' ) );
		add_action( 'template_redirect', array( $this, 'serve_public_files' ), 0 );
		add_filter( 'redirect_canonical', array( $this, 'keep_public_files' ) );
		add_action( 'rest_api_init', array( $this, 'register_routes' ) );
	}

	/**
	 * Instance.
	 *
	 * @return self
	 */
	public static function instance() {
		if ( null === self::$instance ) {
			self::$instance = new self();
		}
		return self::$instance;
	}

	/**
	 * Register public rewrites and flush them.
	 */
	public static function activate() {
		self::instance()->register_rewrites();
		flush_rewrite_rules();
	}

	/**
	 * Remove this plugin's rewrites and flush. Does not delete products.
	 */
	public static function deactivate() {
		global $wp_rewrite;
		if ( $wp_rewrite instanceof WP_Rewrite ) {
			unset( $wp_rewrite->extra_rules_top['\.well-known/sacp\.json/?$'] );
			unset( $wp_rewrite->extra_rules_top['\.well-known/agent-commerce/?$'] );
			unset( $wp_rewrite->extra_rules_top['\.well-known/sacp/?$'] );
			unset( $wp_rewrite->extra_rules_top['llms\.txt/?$'] );
			flush_rewrite_rules();
			return;
		}
		delete_option( 'rewrite_rules' );
	}

	/**
	 * Three draft discovery names, plus /llms.txt. WordPress adds the leading anchor.
	 */
	public function register_rewrites() {
		$discovery = 'index.php?agenthandel_doc=discovery';
		add_rewrite_rule( '\.well-known/sacp\.json/?$', $discovery, 'top' );
		add_rewrite_rule( '\.well-known/agent-commerce/?$', $discovery, 'top' );
		add_rewrite_rule( '\.well-known/sacp/?$', $discovery, 'top' );
		add_rewrite_rule( 'llms\.txt/?$', 'index.php?agenthandel_doc=llms', 'top' );
	}

	/**
	 * Keep the custom query var.
	 *
	 * @param array $vars Vars.
	 * @return array
	 */
	public function query_vars( $vars ) {
		$vars[] = 'agenthandel_doc';
		return $vars;
	}

	/**
	 * Serve discovery JSON and llms.txt before the theme.
	 */
	public function serve_public_files() {
		$doc = get_query_var( 'agenthandel_doc' );
		if ( 'discovery' === $doc ) {
			status_header( 200 );
			wp_send_json( $this->discovery_document(), 200, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE );
		}
		if ( 'llms' === $doc ) {
			status_header( 200 );
			nocache_headers();
			header( 'Content-Type: text/plain; charset=UTF-8' );
			echo $this->llms_text(); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- fixed plain text.
			exit;
		}
	}

	/**
	 * Do not slash-redirect the well-known names.
	 *
	 * @param string|false $redirect Redirect target.
	 * @return string|false
	 */
	public function keep_public_files( $redirect ) {
		$doc = get_query_var( 'agenthandel_doc' );
		if ( 'discovery' === $doc || 'llms' === $doc ) {
			return false;
		}
		return $redirect;
	}

	/**
	 * Public routes. permission_callback is intentionally open.
	 */
	public function register_routes() {
		$open = array( 'permission_callback' => '__return_true' );

		register_rest_route(
			'agent-commerce/v1',
			'/discovery',
			array_merge(
				$open,
				array(
					'methods'  => WP_REST_Server::READABLE,
					'callback' => array( $this, 'rest_discovery' ),
				)
			)
		);

		register_rest_route(
			'agent-commerce/v1',
			'/catalog/search',
			array_merge(
				$open,
				array(
					'methods'  => WP_REST_Server::CREATABLE,
					'callback' => array( $this, 'rest_catalog_search' ),
				)
			)
		);

		register_rest_route(
			'agent-commerce/v1',
			'/catalog/product/(?P<id>\d+)',
			array_merge(
				$open,
				array(
					'methods'  => WP_REST_Server::READABLE,
					'callback' => array( $this, 'rest_catalog_product' ),
				)
			)
		);

		register_rest_route(
			'agent-commerce/v1',
			'/shipping/quote',
			array_merge(
				$open,
				array(
					'methods'  => WP_REST_Server::CREATABLE,
					'callback' => array( $this, 'rest_shipping_quote' ),
				)
			)
		);

		register_rest_route(
			'agent-commerce/v1',
			'/checkout/prepare',
			array_merge(
				$open,
				array(
					'methods'  => WP_REST_Server::CREATABLE,
					'callback' => array( $this, 'rest_checkout_prepare' ),
				)
			)
		);

		register_rest_route(
			'agent-commerce/v1',
			'/mcp',
			array_merge(
				$open,
				array(
					'methods'  => WP_REST_Server::CREATABLE,
					'callback' => array( $this, 'rest_mcp' ),
				)
			)
		);
	}

	/**
	 * GET discovery. The request argument is required so PHP 8 does not reject the REST call.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response
	 */
	public function rest_discovery( WP_REST_Request $request ) {
		unset( $request );
		return new WP_REST_Response( $this->discovery_document(), 200 );
	}

	/**
	 * POST catalog/search.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response
	 */
	public function rest_catalog_search( WP_REST_Request $request ) {
		$body = $this->object_body( $request );
		if ( null === $body ) {
			return new WP_REST_Response( array( 'error' => 'invalid_object' ), 400 );
		}
		$result = $this->catalog_search( $body );
		return new WP_REST_Response( $result['data'], $result['status'] );
	}

	/**
	 * GET catalog/product/{id}.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response
	 */
	public function rest_catalog_product( WP_REST_Request $request ) {
		$result = $this->catalog_product( array( 'id' => $request->get_param( 'id' ) ) );
		return new WP_REST_Response( $result['data'], $result['status'] );
	}

	/**
	 * POST shipping/quote.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response
	 */
	public function rest_shipping_quote( WP_REST_Request $request ) {
		$body = $this->object_body( $request );
		if ( null === $body ) {
			return new WP_REST_Response( array( 'error' => 'invalid_object' ), 400 );
		}
		$result = $this->shipping_quote( $body );
		return new WP_REST_Response( $result['data'], $result['status'] );
	}

	/**
	 * POST checkout/prepare. Does not create an order.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response
	 */
	public function rest_checkout_prepare( WP_REST_Request $request ) {
		$body = $this->object_body( $request );
		if ( null === $body ) {
			return new WP_REST_Response( array( 'error' => 'invalid_object' ), 400 );
		}
		$result = $this->checkout_prepare( $body );
		return new WP_REST_Response( $result['data'], $result['status'] );
	}

	/**
	 * POST mcp. JSON-RPC 2.0.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response
	 */
	public function rest_mcp( WP_REST_Request $request ) {
		return new WP_REST_Response( $this->mcp( $request ), 200 );
	}

	/**
	 * Same document at every discovery name.
	 *
	 * endpoints.catalog_product is added because the OpenAPI skeleton has the route and the example omits it.
	 *
	 * @return array
	 */
	private function discovery_document() {
		return array(
			'protocol'         => 'sacp',
			'version'          => '1.0.0-draft',
			'name'             => 'AgentHandel Standard',
			'capabilities'     => array( 'catalog.search', 'catalog.product', 'shipping.quote', 'checkout.handoff' ),
			'endpoints'        => array(
				'catalog_search'   => $this->site_path( 'wp-json/agent-commerce/v1/catalog/search' ),
				'catalog_product'  => $this->site_path( 'wp-json/agent-commerce/v1/catalog/product/{id}' ),
				'shipping_quote'   => $this->site_path( 'wp-json/agent-commerce/v1/shipping/quote' ),
				'checkout_prepare' => $this->site_path( 'wp-json/agent-commerce/v1/checkout/prepare' ),
			),
			'payment_handoff'  => array( 'swish', 'bankid' ),
			'extensions'       => array(
				'future_rails' => array( 'ekrona', 'digital_euro', 'cards' ),
				'aeo'          => array(
					'llms_txt' => $this->site_path( 'llms.txt' ),
				),
				'mcp'          => array(
					'endpoint' => $this->site_path( 'wp-json/agent-commerce/v1/mcp' ),
				),
			),
		);
	}

	/**
	 * Short answer for /llms.txt.
	 *
	 * @return string
	 */
	private function llms_text() {
		$lines = array(
			'AgentHandel is a draft binding of the AgentHandel Standard (SACP 1.0.0-draft) for this store.',
			'It answers catalog search, one product, a shipping quote, and a checkout handoff.',
			'Discovery: /.well-known/sacp.json (the same document is also at /.well-known/agent-commerce and /.well-known/sacp).',
			'Checkout prepare returns a checkout URL. It does not create an order and it does not charge a card.',
		);
		return implode( "\n", $lines ) . "\n";
	}

	/**
	 * Path under the home URL. Root installs match the discovery example.
	 *
	 * @param string $path Path without a leading slash.
	 * @return string
	 */
	private function site_path( $path ) {
		$prefix = wp_parse_url( home_url( '/' ), PHP_URL_PATH );
		if ( ! is_string( $prefix ) || '' === $prefix ) {
			$prefix = '/';
		}
		if ( '/' !== substr( $prefix, -1 ) ) {
			$prefix .= '/';
		}
		return $prefix . ltrim( (string) $path, '/' );
	}

	/**
	 * JSON object body. Empty object and empty body are valid. A JSON array is not.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return array|null
	 */
	private function object_body( WP_REST_Request $request ) {
		$params = $request->get_json_params();
		if ( null === $params ) {
			return array();
		}
		if ( ! is_array( $params ) ) {
			return null;
		}
		if ( array() !== $params && $this->is_json_list( $params ) ) {
			return null;
		}
		return $params;
	}

	/**
	 * True when the array is a JSON array (0..n keys). An empty array is both {} and [].
	 *
	 * @param array $value Value.
	 * @return bool
	 */
	private function is_json_list( array $value ) {
		$index = 0;
		foreach ( $value as $key => $unused ) {
			if ( $key !== $index ) {
				return false;
			}
			$index++;
		}
		return true;
	}

	/**
	 * WooCommerce is loaded. The plugin still serves discovery when this is false.
	 *
	 * @return bool
	 */
	private function woocommerce_active() {
		return class_exists( 'WooCommerce' ) && function_exists( 'wc_get_product' );
	}

	/**
	 * Search. At most 20 published products.
	 *
	 * @param array $body Body.
	 * @return array{status:int,data:array}
	 */
	private function catalog_search( array $body ) {
		if ( ! $this->woocommerce_active() ) {
			return array(
				'status' => 200,
				'data'   => array( 'products' => array() ),
			);
		}

		$query = '';
		if ( isset( $body['query'] ) && ( is_string( $body['query'] ) || is_numeric( $body['query'] ) ) ) {
			$query = sanitize_text_field( (string) $body['query'] );
			if ( function_exists( 'mb_substr' ) ) {
				$query = mb_substr( $query, 0, 200 );
			} else {
				$query = substr( $query, 0, 200 );
			}
		}

		$max_price = $this->number_or_null( isset( $body['max_price'] ) ? $body['max_price'] : null );

		$args = array(
			'post_type'           => 'product',
			'post_status'         => 'publish',
			'posts_per_page'      => 20,
			'fields'              => 'ids',
			'no_found_rows'       => true,
			'ignore_sticky_posts' => true,
			'orderby'             => 'date',
			'order'               => 'DESC',
		);
		if ( '' !== $query ) {
			$args['s'] = $query;
		}
		if ( null !== $max_price ) {
			$args['meta_query'] = array( // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_query
				array(
					'key'     => '_price',
					'value'   => $max_price,
					'compare' => '<=',
					'type'    => 'DECIMAL(12,4)',
				),
			);
		}
		if ( taxonomy_exists( 'product_visibility' ) ) {
			$args['tax_query'] = array( // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_tax_query
				array(
					'taxonomy' => 'product_visibility',
					'field'    => 'slug',
					'terms'    => array( 'exclude-from-catalog', 'exclude-from-search' ),
					'operator' => 'NOT IN',
				),
			);
		}

		$found    = new WP_Query( $args );
		$products = array();
		foreach ( $found->posts as $post_id ) {
			$product = $this->published_product( $post_id );
			if ( null === $product ) {
				continue;
			}
			$mapped = $this->map_product( $product );
			if ( null !== $max_price ) {
				$amount = $mapped['price']['amount'];
				if ( '' === $amount || (float) $amount > $max_price ) {
					continue;
				}
			}
			$products[] = $mapped;
			if ( count( $products ) >= 20 ) {
				break;
			}
		}
		wp_reset_postdata();

		return array(
			'status' => 200,
			'data'   => array( 'products' => $products ),
		);
	}

	/**
	 * One product by id.
	 *
	 * @param array $body Body.
	 * @return array{status:int,data:array}
	 */
	private function catalog_product( array $body ) {
		if ( ! $this->woocommerce_active() ) {
			return array(
				'status' => 404,
				'data'   => array( 'error' => 'not_found' ),
			);
		}
		$id      = isset( $body['id'] ) ? $body['id'] : 0;
		$product = $this->published_product( $id );
		if ( null === $product ) {
			return array(
				'status' => 404,
				'data'   => array( 'error' => 'not_found' ),
			);
		}
		return array(
			'status' => 200,
			'data'   => $this->map_product( $product ),
		);
	}

	/**
	 * Zone methods only. Numeric flat cost, otherwise an empty amount. No carrier call.
	 *
	 * @param array $body Body.
	 * @return array{status:int,data:array}
	 */
	private function shipping_quote( array $body ) {
		$empty = array(
			'status' => 200,
			'data'   => array( 'options' => array() ),
		);
		if ( ! $this->woocommerce_active() || ! class_exists( 'WC_Shipping_Zones' ) || ! is_callable( array( 'WC_Shipping_Zones', 'get_zone_matching_package' ) ) ) {
			return $empty;
		}

		$country = '';
		if ( isset( $body['country'] ) && is_string( $body['country'] ) ) {
			$raw = strtoupper( sanitize_text_field( $body['country'] ) );
			if ( preg_match( '/^[A-Z]{2}$/', $raw ) ) {
				$country = $raw;
			}
		}
		$postcode = isset( $body['postcode'] ) ? sanitize_text_field( (string) $body['postcode'] ) : '';
		if ( function_exists( 'wc_normalize_postcode' ) ) {
			$postcode = wc_normalize_postcode( $postcode );
		}
		$postcode = substr( $postcode, 0, 20 );
		$city     = isset( $body['city'] ) ? sanitize_text_field( (string) $body['city'] ) : '';
		$city     = function_exists( 'mb_substr' ) ? mb_substr( $city, 0, 100 ) : substr( $city, 0, 100 );

		$contents      = array();
		$contents_cost = 0.0;
		foreach ( $this->cart_lines( $body ) as $line ) {
			$product = $line['product'];
			$qty     = $line['quantity'];
			$unit    = $product->get_price();
			$each    = is_numeric( $unit ) ? (float) $unit : 0.0;
			$line_total = $each * $qty;
			$contents_cost += $line_total;
			$contents[] = array(
				'data'               => $product,
				'quantity'           => $qty,
				'line_total'         => $line_total,
				'line_subtotal'      => $line_total,
				'line_tax'           => 0,
				'line_subtotal_tax'  => 0,
			);
		}

		$package = array(
			'destination'   => array(
				'country'   => $country,
				'state'     => '',
				'postcode'  => $postcode,
				'city'      => $city,
				'address'   => '',
				'address_1' => '',
				'address_2' => '',
			),
			'contents'      => $contents,
			'contents_cost' => $contents_cost,
			'applied_coupons' => array(),
			'user'          => array( 'ID' => 0 ),
			'cart_subtotal' => $contents_cost,
		);

		try {
			$zone = WC_Shipping_Zones::get_zone_matching_package( $package );
		} catch ( Throwable $unused ) {
			return $empty;
		}
		if ( ! is_object( $zone ) || ! is_callable( array( $zone, 'get_shipping_methods' ) ) ) {
			return $empty;
		}

		$currency = function_exists( 'get_woocommerce_currency' ) ? (string) get_woocommerce_currency() : '';
		$options  = array();
		$methods  = $zone->get_shipping_methods( true );
		if ( ! is_array( $methods ) ) {
			return $empty;
		}
		foreach ( $methods as $method ) {
			if ( ! is_object( $method ) ) {
				continue;
			}
			$name = '';
			if ( is_callable( array( $method, 'get_title' ) ) ) {
				$name = wp_strip_all_tags( (string) $method->get_title() );
			}
			if ( '' === $name && is_callable( array( $method, 'get_method_title' ) ) ) {
				$name = wp_strip_all_tags( (string) $method->get_method_title() );
			}
			$options[] = array(
				'name'  => $name,
				'price' => array(
					'amount'   => $this->flat_cost( $method ),
					'currency' => $currency,
				),
			);
		}

		return array(
			'status' => 200,
			'data'   => array( 'options' => $options ),
		);
	}

	/**
	 * Merchant flat cost only. Formulas and live carrier rates stay empty.
	 *
	 * @param object $method Shipping method.
	 * @return string
	 */
	private function flat_cost( $method ) {
		$cost = null;
		if ( is_callable( array( $method, 'get_option' ) ) ) {
			$cost = $method->get_option( 'cost', null );
		}
		if ( ( null === $cost || '' === $cost ) && isset( $method->instance_settings['cost'] ) ) {
			$cost = $method->instance_settings['cost'];
		}
		if ( is_int( $cost ) ) {
			return (string) $cost;
		}
		if ( is_float( $cost ) ) {
			if ( ! is_finite( $cost ) ) {
				return '';
			}
			$rendered = rtrim( rtrim( sprintf( '%.4F', $cost ), '0' ), '.' );
			return $rendered;
		}
		if ( is_string( $cost ) && preg_match( '/^-?\d+(\.\d+)?$/', trim( $cost ) ) ) {
			return trim( $cost );
		}
		return '';
	}

	/**
	 * Checkout URL and add-to-cart links. Names only for payment_handoff.
	 * Never calls wc_create_order, never charges a card, never calls Swish or BankID.
	 *
	 * @param array $body Body.
	 * @return array{status:int,data:array}
	 */
	private function checkout_prepare( array $body ) {
		$checkout_url = '';
		if ( function_exists( 'wc_get_checkout_url' ) ) {
			$checkout_url = esc_url_raw( (string) wc_get_checkout_url() );
		}

		$urls = array();
		if ( $this->woocommerce_active() ) {
			foreach ( $this->cart_lines( $body ) as $line ) {
				$url = add_query_arg(
					array(
						'add-to-cart' => $line['product']->get_id(),
						'quantity'    => $line['quantity'],
					),
					home_url( '/' )
				);
				$urls[] = esc_url_raw( $url );
			}
		}

		return array(
			'status' => 200,
			'data'   => array(
				'checkout_url'     => $checkout_url,
				'add_to_cart_urls' => $urls,
				'payment_handoff'  => array( 'swish', 'bankid' ),
			),
		);
	}

	/**
	 * Valid published cart lines. Invalid rows are skipped. Cap 30.
	 *
	 * @param array $body Body.
	 * @return array<int,array{product:object,quantity:int}>
	 */
	private function cart_lines( array $body ) {
		if ( ! isset( $body['cart'] ) || ! is_array( $body['cart'] ) || ! $this->woocommerce_active() ) {
			return array();
		}
		$lines = array();
		foreach ( $body['cart'] as $row ) {
			if ( count( $lines ) >= 30 ) {
				break;
			}
			if ( ! is_array( $row ) || $this->is_json_list( $row ) || ! isset( $row['id'] ) ) {
				continue;
			}
			$product = $this->published_product( $row['id'] );
			if ( null === $product ) {
				continue;
			}
			$quantity = 1;
			if ( isset( $row['quantity'] ) ) {
				$quantity = $this->quantity( $row['quantity'] );
				if ( $quantity < 1 ) {
					continue;
				}
			}
			$lines[] = array(
				'product'  => $product,
				'quantity' => $quantity,
			);
		}
		return $lines;
	}

	/**
	 * Positive integer quantity, or 0 when the value is present but unusable.
	 *
	 * @param mixed $value Value.
	 * @return int
	 */
	private function quantity( $value ) {
		if ( is_int( $value ) ) {
			$qty = $value;
		} elseif ( is_string( $value ) && preg_match( '/^[0-9]+$/', $value ) ) {
			$qty = (int) $value;
		} elseif ( is_float( $value ) && is_finite( $value ) && floor( $value ) === $value ) {
			$qty = (int) $value;
		} else {
			return 0;
		}
		if ( $qty < 1 ) {
			return 0;
		}
		if ( $qty > 99 ) {
			return 99;
		}
		return $qty;
	}

	/**
	 * Published product, or a published variation of a published parent. Id must be digits only.
	 *
	 * @param mixed $id Id.
	 * @return object|null
	 */
	private function published_product( $id ) {
		if ( ! $this->woocommerce_active() ) {
			return null;
		}
		$product_id = 0;
		if ( is_int( $id ) && $id > 0 ) {
			$product_id = $id;
		} elseif ( is_string( $id ) && preg_match( '/^[0-9]+$/', $id ) ) {
			$product_id = (int) $id;
		} elseif ( is_float( $id ) && $id > 0 && floor( $id ) === $id ) {
			$product_id = (int) $id;
		}
		if ( $product_id < 1 ) {
			return null;
		}
		$product = wc_get_product( $product_id );
		if ( ! is_object( $product ) || ! is_callable( array( $product, 'get_status' ) ) ) {
			return null;
		}
		if ( 'publish' !== $product->get_status() ) {
			return null;
		}
		if ( is_callable( array( $product, 'is_type' ) ) && $product->is_type( 'variation' ) ) {
			$parent = wc_get_product( $product->get_parent_id() );
			if ( ! is_object( $parent ) || 'publish' !== $parent->get_status() ) {
				return null;
			}
		}
		return $product;
	}

	/**
	 * Product fields used by this binding. The draft defines no response schema.
	 * id and name are binding because a row needs them.
	 *
	 * @param object $product Product.
	 * @return array
	 */
	private function map_product( $product ) {
		$currency = function_exists( 'get_woocommerce_currency' ) ? (string) get_woocommerce_currency() : '';
		$raw      = is_callable( array( $product, 'get_price' ) ) ? $product->get_price() : '';
		$amount   = '';
		if ( is_string( $raw ) || is_int( $raw ) || is_float( $raw ) ) {
			$raw = trim( (string) $raw );
			if ( preg_match( '/^\d+(\.\d+)?$/', $raw ) ) {
				$amount = $raw;
			}
		}

		$quantity = null;
		if ( is_callable( array( $product, 'managing_stock' ) ) && $product->managing_stock() && is_callable( array( $product, 'get_stock_quantity' ) ) ) {
			$qty = $product->get_stock_quantity();
			if ( is_numeric( $qty ) ) {
				$quantity = ( (float) $qty === (float) (int) $qty ) ? (int) $qty : (float) $qty;
			}
		}
		$available = is_callable( array( $product, 'is_in_stock' ) ) ? (bool) $product->is_in_stock() : false;
		$name      = is_callable( array( $product, 'get_name' ) ) ? wp_strip_all_tags( (string) $product->get_name() ) : '';

		return array(
			'id'         => (string) $product->get_id(),
			'name'       => $name,
			'price'      => array(
				'amount'   => $amount,
				'currency' => $currency,
			),
			'stock'      => array(
				'quantity'  => $quantity,
				'available' => $available,
			),
			'attributes' => $this->attributes_of( $product ),
			'gtin'       => $this->gtin_of( $product ),
		);
	}

	/**
	 * Attribute pairs. Variation parents and variations use different shapes.
	 *
	 * @param object $product Product.
	 * @return array<int,array{name:string,value:string}>
	 */
	private function attributes_of( $product ) {
		$out = array();
		if ( ! is_callable( array( $product, 'get_attributes' ) ) ) {
			return $out;
		}
		$attributes = $product->get_attributes();
		if ( ! is_array( $attributes ) ) {
			return $out;
		}
		foreach ( $attributes as $key => $attribute ) {
			if ( is_object( $attribute ) && is_callable( array( $attribute, 'get_name' ) ) && is_callable( array( $attribute, 'get_options' ) ) ) {
				$label    = function_exists( 'wc_attribute_label' ) ? wc_attribute_label( (string) $attribute->get_name() ) : (string) $attribute->get_name();
				$values   = array();
				$taxonomy = is_callable( array( $attribute, 'is_taxonomy' ) ) && $attribute->is_taxonomy();
				$options  = $attribute->get_options();
				if ( ! is_array( $options ) ) {
					$options = array();
				}
				foreach ( $options as $option ) {
					if ( $taxonomy ) {
						$term = get_term( (int) $option );
						if ( $term instanceof WP_Term ) {
							$values[] = $term->name;
						}
					} else {
						$values[] = (string) $option;
					}
				}
				$out[] = array(
					'name'  => wp_strip_all_tags( (string) $label ),
					'value' => wp_strip_all_tags( implode( ', ', $values ) ),
				);
				continue;
			}
			if ( is_string( $attribute ) || is_numeric( $attribute ) ) {
				$label = function_exists( 'wc_attribute_label' ) ? wc_attribute_label( (string) $key ) : (string) $key;
				$out[] = array(
					'name'  => wp_strip_all_tags( $label ),
					'value' => wp_strip_all_tags( (string) $attribute ),
				);
			}
		}
		return $out;
	}

	/**
	 * GTIN from the WooCommerce global unique id only. Never the SKU.
	 *
	 * @param object $product Product.
	 * @return string
	 */
	private function gtin_of( $product ) {
		$value = '';
		if ( is_callable( array( $product, 'get_global_unique_id' ) ) ) {
			$value = (string) $product->get_global_unique_id();
		}
		if ( '' === trim( $value ) && is_callable( array( $product, 'get_meta' ) ) ) {
			$meta = $product->get_meta( '_global_unique_id', true );
			if ( is_string( $meta ) ) {
				$value = $meta;
			}
		}
		$value = trim( $value );
		if ( strlen( $value ) > 64 ) {
			return '';
		}
		return $value;
	}

	/**
	 * Finite number, or null when the field is absent or not a number.
	 *
	 * @param mixed $value Value.
	 * @return float|null
	 */
	private function number_or_null( $value ) {
		if ( ! is_int( $value ) && ! is_float( $value ) && ! ( is_string( $value ) && is_numeric( $value ) ) ) {
			return null;
		}
		$number = (float) $value;
		if ( ! is_finite( $number ) ) {
			return null;
		}
		return $number;
	}

	/**
	 * JSON-RPC 2.0: initialize, tools/list, tools/call.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return array
	 */
	private function mcp( WP_REST_Request $request ) {
		$raw = $request->get_body();
		if ( ! is_string( $raw ) || '' === trim( $raw ) ) {
			return $this->rpc_error( null, -32700, 'Parse error' );
		}
		$payload = $request->get_json_params();
		if ( ! is_array( $payload ) ) {
			return $this->rpc_error( null, -32700, 'Parse error' );
		}
		if ( array() !== $payload && $this->is_json_list( $payload ) ) {
			return $this->rpc_error( null, -32600, 'Invalid Request' );
		}
		$id = $this->rpc_id( $payload );
		if ( ! isset( $payload['jsonrpc'] ) || '2.0' !== $payload['jsonrpc'] ) {
			return $this->rpc_error( $id, -32600, 'Invalid Request' );
		}
		if ( ! isset( $payload['method'] ) || ! is_string( $payload['method'] ) ) {
			return $this->rpc_error( $id, -32600, 'Invalid Request' );
		}

		if ( 'initialize' === $payload['method'] ) {
			return array(
				'jsonrpc' => '2.0',
				'id'      => $id,
				'result'  => array(
					'protocolVersion' => '2024-11-05',
					'capabilities'    => array(
						'tools' => array(
							'listChanged' => false,
						),
					),
					'serverInfo'      => array(
						'name'    => 'AgentHandel',
						'version' => AGENTHANDEL_VERSION,
					),
					'instructions'    => 'Draft SACP binding. Checkout prepare does not create an order and does not charge a card.',
				),
			);
		}

		if ( 'tools/list' === $payload['method'] ) {
			return array(
				'jsonrpc' => '2.0',
				'id'      => $id,
				'result'  => array(
					'tools' => $this->mcp_tools(),
				),
			);
		}

		if ( 'tools/call' === $payload['method'] ) {
			return $this->mcp_call( $id, isset( $payload['params'] ) ? $payload['params'] : array() );
		}

		return $this->rpc_error( $id, -32601, 'Method not found' );
	}

	/**
	 * Tool wrappers over the four operations. They do not mutate orders.
	 *
	 * @return array
	 */
	private function mcp_tools() {
		return array(
			array(
				'name'        => 'catalog_search',
				'description' => 'Search published products. Returns at most 20. Does not create an order.',
				'inputSchema' => array(
					'type'       => 'object',
					'properties' => array(
						'query'     => array( 'type' => 'string' ),
						'max_price' => array( 'type' => 'number' ),
					),
				),
			),
			array(
				'name'        => 'catalog_product',
				'description' => 'Get one published product by id.',
				'inputSchema' => array(
					'type'       => 'object',
					'properties' => array(
						'id' => array( 'type' => 'string' ),
					),
					'required'   => array( 'id' ),
				),
			),
			array(
				'name'        => 'shipping_quote',
				'description' => 'List shipping options for an optional destination and cart. Does not invent a rate and does not call a carrier.',
				'inputSchema' => array(
					'type'       => 'object',
					'properties' => array(
						'country'  => array( 'type' => 'string' ),
						'postcode' => array( 'type' => 'string' ),
						'city'     => array( 'type' => 'string' ),
						'cart'     => array( 'type' => 'array' ),
					),
				),
			),
			array(
				'name'        => 'checkout_prepare',
				'description' => 'Return a checkout URL and add-to-cart URLs. Does not create an order and does not charge a card.',
				'inputSchema' => array(
					'type'       => 'object',
					'properties' => array(
						'cart' => array( 'type' => 'array' ),
					),
				),
			),
		);
	}

	/**
	 * tools/call. Content text is the JSON result of the same operation.
	 *
	 * @param mixed $id     JSON-RPC id.
	 * @param mixed $params Params.
	 * @return array
	 */
	private function mcp_call( $id, $params ) {
		if ( ! is_array( $params ) || ( array() !== $params && $this->is_json_list( $params ) ) ) {
			return $this->rpc_error( $id, -32602, 'Invalid params' );
		}
		$name = isset( $params['name'] ) && is_string( $params['name'] ) ? $params['name'] : '';
		if ( ! isset( $params['arguments'] ) ) {
			$args = array();
		} elseif ( is_array( $params['arguments'] ) && ( array() === $params['arguments'] || ! $this->is_json_list( $params['arguments'] ) ) ) {
			$args = $params['arguments'];
		} else {
			return $this->rpc_error( $id, -32602, 'Invalid params' );
		}

		if ( 'catalog_search' === $name ) {
			$result = $this->catalog_search( $args );
		} elseif ( 'catalog_product' === $name ) {
			$result = $this->catalog_product( $args );
		} elseif ( 'shipping_quote' === $name ) {
			$result = $this->shipping_quote( $args );
		} elseif ( 'checkout_prepare' === $name ) {
			$result = $this->checkout_prepare( $args );
		} else {
			return $this->rpc_error( $id, -32602, 'Invalid params' );
		}

		$encoded = wp_json_encode( $result['data'] );
		if ( ! is_string( $encoded ) ) {
			$encoded = '{}';
		}

		return array(
			'jsonrpc' => '2.0',
			'id'      => $id,
			'result'  => array(
				'content' => array(
					array(
						'type' => 'text',
						'text' => $encoded,
					),
				),
				'isError' => $result['status'] >= 400,
			),
		);
	}

	/**
	 * JSON-RPC id is a string, number, or null.
	 *
	 * @param array $payload Payload.
	 * @return int|float|string|null
	 */
	private function rpc_id( array $payload ) {
		if ( ! array_key_exists( 'id', $payload ) ) {
			return null;
		}
		$id = $payload['id'];
		if ( is_int( $id ) || is_float( $id ) || is_string( $id ) || null === $id ) {
			return $id;
		}
		return null;
	}

	/**
	 * JSON-RPC error object.
	 *
	 * @param mixed  $id      Id.
	 * @param int    $code    Code.
	 * @param string $message Message.
	 * @return array
	 */
	private function rpc_error( $id, $code, $message ) {
		return array(
			'jsonrpc' => '2.0',
			'id'      => $id,
			'error'   => array(
				'code'    => $code,
				'message' => $message,
			),
		);
	}
}
