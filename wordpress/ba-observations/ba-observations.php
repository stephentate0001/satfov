<?php
/**
 * Plugin Name: Observation Log
 * Description: Visitors record observations, with photos. Each waits for approval. Put [observations] on a page.
 * Version: 1.0.1
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

const BAOBS_TYPE     = 'ba_observation';
const BAOBS_PHOTOS   = 3;
const BAOBS_BYTES    = 8388608; // 8 MB each
const BAOBS_PER_HOUR = 5;       // submissions from one address
const BAOBS_MIMES    = array( 'jpg|jpeg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp' );
const BAOBS_FIELDS   = array(
	'observer'  => 'Your name',
	'target'    => 'What you observed',
	'when'      => 'Date and time',
	'place'     => 'Where (a town or site name is enough)',
	'equipment' => 'Equipment',
	'sky'       => 'Sky conditions',
);
const BAOBS_REQUIRED = array( 'observer', 'target', 'when' );

add_action( 'init', function () {
	// Not publicly queryable: entries appear only through the shortcode.
	register_post_type( BAOBS_TYPE, array(
		'labels'       => array( 'name' => 'Observations', 'singular_name' => 'Observation' ),
		'public'       => false,
		'show_ui'      => true,
		'menu_icon'    => 'dashicons-visibility',
		'supports'     => array( 'title', 'editor' ),
		'map_meta_cap' => true,
	) );
} );

/** The uploaded files as a list, leaving out empty slots. */
function baobs_files() {
	$files = array();
	if ( empty( $_FILES['obs_photos']['name'] ) || ! is_array( $_FILES['obs_photos']['name'] ) ) {
		return $files;
	}
	foreach ( array_keys( $_FILES['obs_photos']['name'] ) as $i ) {
		if ( UPLOAD_ERR_NO_FILE === $_FILES['obs_photos']['error'][ $i ] ) {
			continue;
		}
		$file = array();
		foreach ( array( 'name', 'type', 'tmp_name', 'error', 'size' ) as $key ) {
			$file[ $key ] = $_FILES['obs_photos'][ $key ][ $i ];
		}
		$files[] = $file;
	}
	return $files;
}

/** Why the photos cannot be accepted, or '' if they can. */
function baobs_photo_problem( $files ) {
	if ( count( $files ) > BAOBS_PHOTOS ) {
		return 'Please choose no more than ' . BAOBS_PHOTOS . ' photos.';
	}
	foreach ( $files as $file ) {
		if ( UPLOAD_ERR_OK !== $file['error'] || $file['size'] > BAOBS_BYTES ) {
			return 'Each photo must be under 8 MB.';
		}
		$size = @getimagesize( $file['tmp_name'] );
		if ( ! $size || ! in_array( $size['mime'], BAOBS_MIMES, true ) || $size[0] * $size[1] > 50000000 ) {
			return 'Photos must be JPEG, PNG or WebP, and no more than 50 megapixels.';
		}
	}
	return '';
}

/**
 * Saves one photo to the media library. It is re-encoded and stripped of its
 * metadata, which can include where it was taken.
 */
function baobs_save_photo( $file, $post_id ) {
	$extension    = strtolower( pathinfo( $file['name'], PATHINFO_EXTENSION ) );
	$file['name'] = 'observation-' . strtolower( wp_generate_password( 16, false ) ) . '.' . $extension;
	$moved        = wp_handle_upload( $file, array( 'test_form' => false, 'mimes' => BAOBS_MIMES ) );
	if ( isset( $moved['error'] ) ) {
		return false;
	}
	$editor = wp_get_image_editor( $moved['file'] );
	if ( is_wp_error( $editor ) ) {
		wp_delete_file( $moved['file'] );
		return false;
	}
	$editor->maybe_exif_rotate();
	$editor->resize( 2400, 2400 ); // only ever shrinks
	$saved = $editor->save( $moved['file'] );
	if ( is_wp_error( $saved ) || $saved['path'] !== $moved['file'] ) {
		wp_delete_file( $moved['file'] );
		return false;
	}
	// GD drops metadata when it saves; Imagick keeps it unless told.
	if ( class_exists( 'Imagick' ) ) {
		try {
			$image = new Imagick( $moved['file'] );
			$image->stripImage();
			$image->writeImage( $moved['file'] );
			$image->clear();
		} catch ( Exception $e ) {
			wp_delete_file( $moved['file'] );
			return false;
		}
	}
	$id = wp_insert_attachment( array(
		'post_mime_type' => $moved['type'],
		'post_title'     => 'Observation photo',
		'post_status'    => 'inherit',
	), $moved['file'], $post_id );
	if ( ! $id ) {
		return false;
	}
	wp_update_attachment_metadata( $id, wp_generate_attachment_metadata( $id, $moved['file'] ) );
	return true;
}

/** Stores a submission. Returns '' or the reason it was refused. */
function baobs_submit() {
	// A field people cannot see; only form-filling robots complete it.
	if ( ! empty( $_POST['obs_website'] ) ) {
		return 'Your entry could not be accepted.';
	}
	$values = array();
	foreach ( BAOBS_FIELDS as $key => $label ) {
		$values[ $key ] = mb_substr( sanitize_text_field( wp_unslash( $_POST[ 'obs_' . $key ] ?? '' ) ), 0, 200 );
		if ( in_array( $key, BAOBS_REQUIRED, true ) && '' === $values[ $key ] ) {
			return 'Please fill in: ' . $label . '.';
		}
	}
	$notes = mb_substr( sanitize_textarea_field( wp_unslash( $_POST['obs_notes'] ?? '' ) ), 0, 5000 );
	$files = baobs_files();
	$problem = baobs_photo_problem( $files );
	if ( $problem ) {
		return $problem;
	}
	$limit = 'baobs_' . md5( $_SERVER['REMOTE_ADDR'] ?? '' );
	$count = (int) get_transient( $limit );
	if ( $count >= BAOBS_PER_HOUR && ! current_user_can( 'edit_posts' ) ) {
		return 'That is a lot of entries at once. Please try again in an hour.';
	}
	set_transient( $limit, $count + 1, HOUR_IN_SECONDS );

	$id = wp_insert_post( wp_slash( array(
		'post_type'    => BAOBS_TYPE,
		'post_status'  => 'pending',
		'post_title'   => $values['target'] . ' – ' . $values['observer'],
		'post_content' => $notes,
	) ), true );
	if ( is_wp_error( $id ) ) {
		return 'Your entry could not be saved. Please try again.';
	}
	foreach ( $values as $key => $value ) {
		update_post_meta( $id, 'obs_' . $key, wp_slash( $value ) );
	}
	require_once ABSPATH . 'wp-admin/includes/file.php';
	require_once ABSPATH . 'wp-admin/includes/image.php';
	$lost = 0;
	foreach ( $files as $file ) {
		$lost += baobs_save_photo( $file, $id ) ? 0 : 1;
	}
	wp_mail(
		get_option( 'admin_email' ),
		'New observation awaiting approval',
		$values['observer'] . ' recorded ' . $values['target'] . ".\n" .
		( $lost ? "$lost photo(s) could not be processed.\n" : '' ) .
		admin_url( 'edit.php?post_status=pending&post_type=' . BAOBS_TYPE )
	);
	return '';
}

// Handle the form before any output, then redirect so a reload does not repost.
add_action( 'template_redirect', function () {
	if ( 'POST' !== ( $_SERVER['REQUEST_METHOD'] ?? '' ) ) {
		return;
	}
	// A request over the server's size limit arrives with nothing in it.
	if ( empty( $_POST ) && isset( $_GET['obs_send'] ) ) {
		$GLOBALS['baobs_problem'] = 'Those photos are too large to send together. Try fewer or smaller ones.';
		return;
	}
	if ( ! isset( $_POST['obs_submit'] ) ) {
		return;
	}
	$problem = baobs_submit();
	if ( '' === $problem ) {
		wp_safe_redirect( add_query_arg( 'obs_sent', '1', get_permalink() ) );
		exit;
	}
	$GLOBALS['baobs_problem'] = $problem;
} );

add_action( 'before_delete_post', function ( $post_id ) {
	if ( BAOBS_TYPE === get_post_type( $post_id ) ) {
		foreach ( get_attached_media( 'image', $post_id ) as $photo ) {
			wp_delete_attachment( $photo->ID, true );
		}
	}
} );

// Show the fields and photos beside the entry, so it can be judged before approval.
add_action( 'add_meta_boxes_' . BAOBS_TYPE, function () {
	add_meta_box( 'baobs_details', 'Details and photos', function ( $post ) {
		foreach ( BAOBS_FIELDS as $key => $label ) {
			echo '<p><strong>' . esc_html( $label ) . ':</strong> ' . esc_html( get_post_meta( $post->ID, 'obs_' . $key, true ) ) . '</p>';
		}
		foreach ( get_attached_media( 'image', $post->ID ) as $photo ) {
			echo wp_get_attachment_image( $photo->ID, 'medium' ) . ' ';
		}
	} );
} );

function baobs_form() {
	$out = '';
	if ( isset( $_GET['obs_sent'] ) ) {
		$out .= '<p class="baobs-note">Thank you. Your observation will appear once it has been approved.</p>';
	}
	if ( ! empty( $GLOBALS['baobs_problem'] ) ) {
		$out .= '<p class="baobs-note baobs-problem">' . esc_html( $GLOBALS['baobs_problem'] ) . '</p>';
	}
	$out .= '<form class="baobs-form" method="post" enctype="multipart/form-data" action="' . esc_url( add_query_arg( 'obs_send', '1', get_permalink() ) ) . '">';
	foreach ( BAOBS_FIELDS as $key => $label ) {
		// Filled in from a failed attempt, or from the link on the tools site.
		$value    = wp_unslash( $_POST[ 'obs_' . $key ] ?? $_GET[ 'obs_' . $key ] ?? '' );
		$required = in_array( $key, BAOBS_REQUIRED, true ) ? ' required' : '';
		$type     = 'when' === $key ? 'datetime-local' : 'text';
		$out     .= '<label>' . esc_html( $label ) . ( $required ? ' *' : '' ) .
			'<input type="' . $type . '" name="obs_' . $key . '" maxlength="200" value="' . esc_attr( is_string( $value ) ? $value : '' ) . '"' . $required . '></label>';
	}
	$notes = wp_unslash( $_POST['obs_notes'] ?? '' );
	$out  .= '<label>Notes<textarea name="obs_notes" rows="6" maxlength="5000">' . esc_textarea( is_string( $notes ) ? $notes : '' ) . '</textarea></label>';
	$out  .= '<label>Photos (up to ' . BAOBS_PHOTOS . ', 8 MB each)<input type="file" name="obs_photos[]" accept="image/jpeg,image/png,image/webp" multiple></label>';
	$out  .= '<label class="baobs-hp" aria-hidden="true">Leave this empty<input type="text" name="obs_website" tabindex="-1" autocomplete="off"></label>';
	$out  .= '<p>Your name, entry and photos will be public once approved.</p>';
	$out  .= '<button type="submit" name="obs_submit" value="1">Submit observation</button></form>';
	return $out;
}

function baobs_list() {
	$page  = max( 1, (int) ( $_GET['obs_page'] ?? 1 ) );
	$query = new WP_Query( array( 'post_type' => BAOBS_TYPE, 'post_status' => 'publish', 'posts_per_page' => 10, 'paged' => $page ) );
	$out   = '<div class="baobs-list">';
	foreach ( $query->posts as $post ) {
		$meta = function ( $key ) use ( $post ) {
			return get_post_meta( $post->ID, 'obs_' . $key, true );
		};
		$time = strtotime( $meta( 'when' ) );
		$out .= '<article><h3>' . esc_html( $meta( 'target' ) ) . '</h3>';
		$out .= '<p class="baobs-by">' . esc_html( implode( ' · ', array_filter( array(
			$meta( 'observer' ), $time ? gmdate( 'j M Y, H:i', $time ) : $meta( 'when' ), $meta( 'place' ) ) ) ) ) . '</p>';
		foreach ( array( 'equipment', 'sky' ) as $key ) {
			if ( $meta( $key ) ) {
				$out .= '<p><strong>' . esc_html( BAOBS_FIELDS[ $key ] ) . ':</strong> ' . esc_html( $meta( $key ) ) . '</p>';
			}
		}
		// Shown as plain text: no links, markup or shortcodes from visitors.
		$out .= '<p>' . str_replace( '[', '&#91;', nl2br( esc_html( $post->post_content ) ) ) . '</p><div class="baobs-photos">';
		foreach ( get_attached_media( 'image', $post->ID ) as $photo ) {
			$out .= '<a href="' . esc_url( wp_get_attachment_url( $photo->ID ) ) . '">' . wp_get_attachment_image( $photo->ID, 'medium' ) . '</a>';
		}
		$out .= '</div></article>';
	}
	if ( ! $query->posts ) {
		$out .= '<p>No observations yet.</p>';
	}
	if ( $page > 1 ) {
		$out .= '<a href="' . esc_url( add_query_arg( 'obs_page', $page - 1, get_permalink() ) ) . '">Newer</a> ';
	}
	if ( $page < $query->max_num_pages ) {
		$out .= '<a href="' . esc_url( add_query_arg( 'obs_page', $page + 1, get_permalink() ) ) . '">Older</a>';
	}
	return $out . '</div>';
}

add_shortcode( 'observations', function () {
	$style = '<style>.baobs-form label{display:block;margin:0 0 12px}.baobs-form input,.baobs-form textarea{display:block;width:100%;box-sizing:border-box}' .
		'.baobs-hp{position:absolute;left:-9999px}.baobs-form button{background:#fff!important;color:#14233c!important;border:1px solid #14233c!important;padding:10px 22px;cursor:pointer}.baobs-note{padding:10px;border:1px solid currentColor}.baobs-list article{border-top:1px solid #8884;padding:16px 0}' .
		'.baobs-by{opacity:.75}.baobs-photos{display:flex;flex-wrap:wrap;gap:8px}.baobs-photos img{max-width:240px;height:auto}</style>';
	return $style . baobs_form() . '<h2>Recent observations</h2>' . baobs_list();
} );
