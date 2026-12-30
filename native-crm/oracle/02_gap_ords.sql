-- Review draft. Registers an UNPUBLISHED module in the dedicated ORDS parsing schema.
-- Its only handler returns the BLOB as application/json, without an ORDS collection wrapper.
whenever sqlerror exit failure rollback
set define off

declare
    l_roles owa.vc_arr;
    l_patterns owa.vc_arr;
    l_modules owa.vc_arr;
begin
    if sys_context('USERENV', 'SESSION_USER') <> 'CW_GAP_API'
       or sys_context('USERENV', 'CURRENT_SCHEMA') <> 'CW_GAP_API' then
        raise_application_error(-20000, 'Dedicated CW_GAP_API schema required.');
    end if;

    ords.define_module(
        p_module_name => 'controlward.gaps.v1', p_base_path => 'controlward/gaps/v1/',
        p_items_per_page => 0, p_status => 'NOT_PUBLISHED');
    ords.define_template(p_module_name => 'controlward.gaps.v1', p_pattern => 'active');
    ords.define_handler(
        p_module_name => 'controlward.gaps.v1', p_pattern => 'active', p_method => 'GET',
        p_source_type => ords.source_type_media, p_items_per_page => 0,
        p_source => q'[
            select 'application/json',
                   cw_gap_owner.cw_gap_page_v1(:current_user, :snapshot, :start_at)
              from dual
        ]');

    ords.create_role(p_role_name => 'controlward.gaps.read');
    l_roles(1) := 'controlward.gaps.read';
    l_modules(1) := 'controlward.gaps.v1';
    ords.define_privilege(
        p_privilege_name => 'controlward.gaps.v1.read', p_roles => l_roles,
        p_patterns => l_patterns, p_modules => l_modules,
        p_label => 'ControlWard GAP snapshot read',
        p_description => 'Read active GAP clusters and their scores.');
    commit;
end;
/
