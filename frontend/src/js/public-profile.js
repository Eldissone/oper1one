(() => {
  const profile = window.__PUBLIC_PROFILE__ || {};
  const profileUrl = profile.profileUrl || `${window.location.origin}${window.location.pathname}`;
  const shortUrl = profile.shortUrl || '';
  const shareUrl = profile.shareUrl || shortUrl || profileUrl;
  const isPreview = Boolean(profile.preview);
  const isSecureShare = Boolean(profile.secureShare || profile.shareToken || (shareUrl && shareUrl.includes('/s/')));
  const fullName = profile.fullName || profile.username || 'Oper1One';
  const shareText = `Conheça ${fullName} na Oper1One`;

  const showToast = (message, type = 'info') => {
    const toast = document.createElement('div');
    toast.style.position = 'fixed';
    toast.style.bottom = '24px';
    toast.style.right = '24px';
    toast.style.background = type === 'error' ? '#ef4444' : '#111827';
    toast.style.color = '#fff';
    toast.style.padding = '10px 16px';
    toast.style.borderRadius = '999px';
    toast.style.fontSize = '13px';
    toast.style.zIndex = '9999';
    toast.textContent = message;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 3200);
  };

  const copyToClipboard = async (value) => {
    try {
      await navigator.clipboard.writeText(value);
      showToast('Link copiado!');
    } catch (error) {
      showToast('Não foi possível copiar.', 'error');
    }
  };

  const openShareWindow = (url) => {
    window.open(url, '_blank', 'width=620,height=520');
  };

  document.querySelectorAll('[data-action="copy-link"]').forEach((button) => {
    button.addEventListener('click', () => copyToClipboard(shareUrl));
  });

  document.querySelectorAll('[data-copy="profile"]').forEach((button) => {
    button.addEventListener('click', () => copyToClipboard(isPreview ? shareUrl : profileUrl));
  });

  document.querySelectorAll('[data-copy="short"]').forEach((button) => {
    button.addEventListener('click', () => {
      if (!shortUrl || shortUrl === '-') {
        showToast('Link curto indisponível.', 'error');
        return;
      }
      copyToClipboard(shortUrl);
    });
  });

  document.querySelectorAll('[data-share]').forEach((button) => {
    button.addEventListener('click', () => {
      const platform = button.dataset.share;
      const encodedUrl = encodeURIComponent(shareUrl);
      const encodedText = encodeURIComponent(shareText);

      const urls = {
        whatsapp: `https://wa.me/?text=${encodedText} ${encodedUrl}`,
        linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`,
        facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
        twitter: `https://twitter.com/intent/tweet?text=${encodedText}&url=${encodedUrl}`
      };

      if (urls[platform]) {
        openShareWindow(urls[platform]);
      }
    });
  });

  const shareNativeBtn = document.querySelector('[data-action="share-native"]');
  if (shareNativeBtn) {
    shareNativeBtn.addEventListener('click', async () => {
      if (navigator.share) {
        try {
          await navigator.share({
            title: fullName,
            text: shareText,
            url: shareUrl
          });
        } catch (error) {
          showToast('Não foi possível partilhar.', 'error');
        }
      } else {
        copyToClipboard(shareUrl);
      }
    });
  }


  const profileLinkEl = document.querySelector('[data-link="profile"]');
  const shortLinkEl = document.querySelector('[data-link="short"]');
  const profileLabelEl = document.querySelector('[data-label="profile"]');
  if (profileLinkEl && (isPreview || isSecureShare)) {
    profileLinkEl.textContent = shareUrl;
  }
  if (shortLinkEl && isPreview) {
    shortLinkEl.textContent = '-';
  }
  if (profileLabelEl) {
    if (isPreview) {
      profileLabelEl.textContent = 'Link de preview';
    } else if (isSecureShare) {
      profileLabelEl.textContent = 'Link seguro';
    }
  }

  const escapeVCard = (value = '') => String(value)
    .replace(/\\\\/g, '\\\\\\\\')
    .replace(/\\n/g, ' ')
    .replace(/;/g, '\\\\;')
    .replace(/,/g, '\\\\,');

  const downloadVCardBtn = document.querySelector('[data-action="download-vcard"]');
  if (downloadVCardBtn) {
    downloadVCardBtn.addEventListener('click', () => {
      const name = fullName || 'Oper1One';
      const parts = name.trim().split(/\\s+/);
      const lastName = parts.length > 1 ? parts.pop() : '';
      const firstName = parts.join(' ');
      const lines = [
        'BEGIN:VCARD',
        'VERSION:3.0',
        `N:${escapeVCard(lastName)};${escapeVCard(firstName)};;;`,
        `FN:${escapeVCard(name)}`,
        `URL:${profileUrl}`
      ];

      if (profile.bio) {
        lines.push(`NOTE:${escapeVCard(profile.bio)}`);
      }

      if (profile.links) {
        Object.entries(profile.links).forEach(([key, url]) => {
          if (url) {
            lines.push(`X-SOCIALPROFILE;type=${escapeVCard(key)}:${escapeVCard(url)}`);
          }
        });
      }

      lines.push('END:VCARD');

      const blob = new Blob([lines.join('\\n')], { type: 'text/vcard;charset=utf-8' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `Oper1One-${profile.username || 'perfil'}.vcf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(link.href);
    });
  }

  const canvas = document.getElementById('qr-canvas');
  if (canvas) {
    if (window.QRCode && typeof window.QRCode.toCanvas === 'function') {
      window.QRCode.toCanvas(canvas, shareUrl, { width: 160, margin: 1 }, (error) => {
        if (error) {
          console.warn('QR code error:', error);
        }
      });
    } else {
      const img = document.createElement('img');
      img.alt = 'QR Code';
      img.width = 160;
      img.height = 160;
      img.src = `https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(shareUrl)}`;
      canvas.replaceWith(img);
    }
  }
})();
