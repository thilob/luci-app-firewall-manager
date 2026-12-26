include $(TOPDIR)/rules.mk

PKG_VERSION:=0.6
PKG_RELEASE:=1
PKG_PO_VERSION:=$(PKG_VERSION)-r$(PKG_RELEASE)

LUCI_TITLE:=Firewall Manager
LUCI_MAINTAINER:=
LUCI_DEPENDS:=+luci-base

MANAGER_ROOT:=$(realpath $(CURDIR)/..)
PKG_FILE_DEPENDS+=$(MANAGER_ROOT)/templates $(MANAGER_ROOT)/template-schema.json $(MANAGER_ROOT)/tools/build_catalog.py

define Build/Prepare/luci-app-firewall-manager
	python3 $(MANAGER_ROOT)/tools/build_catalog.py $(PKG_BUILD_DIR)/htdocs/luci-static/resources/firewallmanager/catalog.json
endef

define Package/luci-app-firewall-manager/conffiles
/etc/config/firewall_manager
endef

include $(TOPDIR)/feeds/luci/luci.mk

# call BuildPackage - OpenWrt buildroot signature
