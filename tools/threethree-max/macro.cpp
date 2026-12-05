// Expand corridors until the next pickup or purchase. Independent paid moves can be deferred.
// With a bounded beam or omitted coin-only moves this program supplies witnesses, not a proof.
#define main gate_beam
#include "search.cpp"
#undef main
struct Macro {
    State state;
    array<unsigned char,30> path{};
    int length=0;
};
bool hitsItemMask(const Mask&a,const Mask&b){
    for(int w=0;w<3;w++)if((a.a[w]^b.a[w])&items.a[w])return true;
    return false;
}
int maxShopHP(){
    int h=0;for(auto b:buys)if(b.option==0)h+=b.bonus;return h;
}
int paidHp(int money){
    int h=0;for(auto b:buys)if(b.option==0&&money>=b.threshold)h+=b.bonus;return h;
}
bool bought(int from,int to){
    for(auto b:buys)if(from<b.threshold&&b.threshold<=to)return true;
    return false;
}
int upper(const State&s){
    int aa=27,dd=17;for(auto b:buys){if(b.option==1)aa+=b.bonus;if(b.option==2)dd+=b.bonus;}
    return s.hp+300*(8-s.pots)+maxShopHP()-paidHp(s.money)-(s.done.has(warden)?0:cost(222,aa,dd));
}
struct Next {
    vector<Macro> children;
    unordered_map<Mask,int,Hash> where;
    void accept(const Macro& m){
        auto [it,added]=where.emplace(m.state.done,children.size());
        if(added)children.push_back(m);
        else if(m.state.hp>children[it->second].state.hp)children[it->second]=m;
    }
    void explore(const Macro& m,Mask options,const Mask& originalFront){
        const State& s=m.state;
        for(int w=0;w<3;w++)for(Word v=options.a[w];v;v&=v-1){
            int k=w*64+__builtin_ctzll(v),t=typ[k];
            if(t==89||t==222||(t==81&&!s.ky)||(t==83&&!s.kr)||cost(t,s.atk,s.def)>=s.hp)continue;
            Macro child=m;
            if(child.length>=30)throw runtime_error("corridor overflow");
            child.path[child.length++]=k;
            take(child.state,k);collect(child.state);
            if(upper(child.state)<=incumbent)continue;
            if(hitsItemMask(s.done,child.state.done)||bought(s.money,child.state.money)){
                accept(child);
            }else{
                Mask newly=child.state.front;
                for(int j=0;j<3;j++)newly.a[j]&=~originalFront.a[j];
                if(child.length<16)explore(child,newly,originalFront);
                // Gold can itself fund a purchase even without a new pickup.
                for(auto b:buys)if(s.money<b.threshold&&b.threshold-child.state.money<=3&&typ[k]>=200){accept(child);break;}
            }
        }
    }
};
double macroRank(const State&s,int depth){
    int loss=150+300*s.pots+paidHp(s.money)-s.hp;
    int seedCount=0;for(int w=0;w<3;w++)seedCount+=__builtin_popcountll(s.done.a[w]&seedMask.a[w]);
    double gear=(min(22,s.atk)-10)*(mode%3==0?50.:36.)+max(s.atk-22,0)*15.+min(15,s.def)*(mode%3==2?52.:68.)+max(0,s.def-15)*19.;
    double progress= min(s.money,40)*4.+s.pots*(mode%4==1?45.:25.)+ min(4,s.ky)*22.+s.kr*8.;
    double diversity=(mix(Hash{}(s.done)+mode*512341ULL)%1000)/1000.*(mode>=4?30:1);
    return -loss+gear+progress+min(s.hp,240)*.28+seedCount*(mode%4==0?6.:mode%4==2?14.:1.)+diversity;
}
int main(int argc,char**argv){
    if(argc<7)return 2;
    ifstream graph(argv[1]);cin.rdbuf(graph.rdbuf());load();
    width=stoi(argv[2]);checkpoint=stoi(argv[3]);mode=stoi(argv[4]);dest=argv[5];setPolicy(argv[6]);
    if(argc>7)incumbent=stoi(argv[7]);
    State init;init.front=start;collect(init);
    for(int j=0;j<checkpoint;j++){
        int k=seed[j];if(init.done.has(k))continue;
        if(!init.front.has(k)||cost(typ[k],init.atk,init.def)>=init.hp||(typ[k]==81&&!init.ky)||(typ[k]==83&&!init.kr))return 3;
        take(init,k);int h=history.size();history.push_back({init.came,k});init.came=h;collect(init);
    }
    vector<State> layer{init};long long expanded=0;
    for(int depth=0;depth<100&&!layer.empty();depth++){
        Next next;next.where.reserve(layer.size()*8);
        for(auto&s:layer){
            finish(s);if(upper(s)<=incumbent)continue;
            Macro m;m.state=s;next.explore(m,s.front,s.front);
        }
        expanded+=layer.size();auto&cs=next.children;
        for(auto&m:cs)m.state.value=macroRank(m.state,depth);
        if(width&&(int)cs.size()>width){
            nth_element(cs.begin(),cs.begin()+width,cs.end(),[](const Macro&a,const Macro&b){return a.state.value>b.state.value;});cs.resize(width);
        }
        layer.clear();
        for(auto&m:cs){
            for(int i=0;i<m.length;i++){int h=history.size();history.push_back({m.state.came,m.path[i]});m.state.came=h;}
            layer.push_back(m.state);
        }
    }
    cerr<<"macro width "<<width<<" cp "<<checkpoint<<" mode "<<mode<<" policy "<<policy<<" expanded "<<expanded<<" best "<<incumbent<<"\n";
}
